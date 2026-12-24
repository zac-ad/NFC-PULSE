import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { createSupabaseServerClient } from '@/lib/supabaseServerAuth';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { consumeVerificationToken } from '@/lib/activationVerification';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!(await checkRateLimit(`activation-verify:${ip}`, 10, 600))) {
    return NextResponse.json({ error: 'Too many verification attempts. Please wait.' }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid verification request.' }, { status: 400 });
  }

  const { token } = body;
  if (!token || typeof token !== 'string') {
    return NextResponse.json({ error: 'Missing or invalid verification token.' }, { status: 400 });
  }

  // Atomically consume token and transition request to EMAIL_VERIFIED
  const consumeResult = await consumeVerificationToken(token);
  if (!consumeResult.success || !consumeResult.requestId || !consumeResult.email) {
    return NextResponse.json(
      { error: consumeResult.error || 'Verification link is invalid or has already been used.' },
      { status: 400 }
    );
  }

  const email = consumeResult.email.toLowerCase().trim();
  let resolvedUserId: string | null = null;

  // Identity resolution after proof:
  // Prefer O(1) lookup via accounts.auth_user_id before falling back to paginated Auth scan.
  try {
    let existingUser: { id: string; email?: string; email_confirmed_at?: string | null } | null = null;

    const { data: accountRow } = await supabaseAdmin
      .from('accounts')
      .select('auth_user_id')
      .eq('email', email)
      .maybeSingle();

    if (accountRow?.auth_user_id) {
      const { data: byIdData } = await supabaseAdmin.auth.admin.getUserById(accountRow.auth_user_id);
      if (byIdData?.user && byIdData.user.email?.toLowerCase().trim() === email) {
        existingUser = byIdData.user;
      }
    }

    if (!existingUser) {
      const perPage = 200;
      for (let page = 1; page <= 50; page += 1) {
        const { data: userData, error: listError } = await supabaseAdmin.auth.admin.listUsers({
          page,
          perPage,
        });
        if (listError) {
          console.error('Failed to query auth users during activation verification:', listError.message);
          break;
        }
        const batch = userData?.users || [];
        const match = batch.find(u => u.email?.toLowerCase().trim() === email);
        if (match) {
          existingUser = match;
          break;
        }
        if (batch.length < perPage) break;
      }
    }

    if (!existingUser) {
      // No Auth user exists: create one confirmed as a direct result of token proof
      const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email,
        email_confirm: true,
      });
      if (createError) {
        console.error('Failed to create confirmed auth user after email verification:', createError.message);
      } else {
        resolvedUserId = created.user?.id ?? null;
      }
    } else {
      resolvedUserId = existingUser.id;
      if (!existingUser.email_confirmed_at) {
        // Existing user is unconfirmed: confirm email only
        const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
          email_confirm: true,
        });
        if (updateError) {
          console.error('Failed to confirm existing auth user after email verification:', updateError.message);
        }
      }
    }
    // If user exists and is already confirmed, leave credentials/metadata untouched.
  } catch (identityErr) {
    console.error('Identity resolution error:', identityErr instanceof Error ? identityErr.message : identityErr);
  }

  // 1-click session + finalization: sign the verified user in and claim the card immediately
  let activated = false;
  let redirectTo: string | null = null;

  try {
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });

    const hashedToken = linkData?.properties?.hashed_token;
    if (!resolvedUserId && linkData?.user?.id) {
      resolvedUserId = linkData.user.id;
    }

    if (linkError || !hashedToken) {
      console.error('Failed to generate session link after verification:', linkError?.message);
    } else {
      const supabase = await createSupabaseServerClient();
      const { data: sessionData, error: verifyOtpError } = await supabase.auth.verifyOtp({
        token_hash: hashedToken,
        type: 'magiclink',
      });

      const authUserId = sessionData?.user?.id || resolvedUserId;
      if (verifyOtpError || !authUserId) {
        console.error('Failed to establish session after email verification:', verifyOtpError?.message);
      } else {
        const { data: finalizeData, error: finalizeError } = await supabaseAdmin.rpc('finalize_card_activation', {
          p_request_id: consumeResult.requestId,
          p_auth_user_id: authUserId,
        });

        const finalizeResult = finalizeData as { success?: boolean; error?: string } | null;
        if (finalizeError || !finalizeResult?.success) {
          console.error('1-click activation finalization failed:', finalizeError?.message || finalizeResult?.error);
          redirectTo = `/activate/retry?request_id=${encodeURIComponent(consumeResult.requestId)}`;
        } else {
          activated = true;
          redirectTo = '/dashboard?activated=1';
        }
      }
    }
  } catch (autoErr) {
    console.error('1-click activation error:', autoErr instanceof Error ? autoErr.message : autoErr);
  }

  const response = NextResponse.json({
    success: true,
    activated,
    redirectTo,
    requestId: consumeResult.requestId,
    email: consumeResult.email,
    slug: consumeResult.slug,
    profileType: consumeResult.profileType,
  });

  if (activated) {
    response.cookies.set('pulse_activation_request', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  } else {
    // Bind the verified activation request into an HttpOnly cookie for resume/retry flows
    response.cookies.set('pulse_activation_request', consumeResult.requestId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 60, // 30 minutes
    });
  }

  return response;
}
