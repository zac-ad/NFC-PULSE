// Authenticated instant card pairing endpoint.
// Allows already-signed-in users (with a confirmed email) to pair an unclaimed card
// using Card Code + Activation Secret without needing a second verification email.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabaseServerAuth';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { hashActivationSecret } from '@/lib/activationSecret';

async function getVerifiedAuthUser(request: Request) {
  const authHeader = request.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      const client = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      );
      const { data: { user } } = await client.auth.getUser(token);
      if (user) return user;
    }
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user || null;
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!(await checkRateLimit(`card-claim-ip:${ip}`, 5, 600))) {
    return NextResponse.json({ error: 'Too many attempts. Please wait and try again.' }, { status: 429 });
  }

  const user = await getVerifiedAuthUser(request);
  if (!user?.id || !user.email || !user.email_confirmed_at) {
    return NextResponse.json(
      { error: 'Please sign in with a verified email to pair a card.' },
      { status: 401 }
    );
  }

  if (!(await checkRateLimit(`card-claim-user:${user.id}`, 5, 600))) {
    return NextResponse.json({ error: 'Too many attempts. Please wait and try again.' }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const cleanCode = typeof body.cardCode === 'string' ? body.cardCode.trim().toUpperCase() : '';
  const cleanSecret = typeof body.activationSecret === 'string' ? body.activationSecret.trim() : '';

  if (
    cleanCode.length < 4 ||
    cleanCode.length > 64 ||
    cleanSecret.length < 20 ||
    cleanSecret.length > 200
  ) {
    return NextResponse.json(
      { error: 'Please check your card code and activation secret and try again.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabaseAdmin.rpc('claim_card_for_authenticated_user', {
    p_card_code: cleanCode,
    p_activation_secret_hash: hashActivationSecret(cleanSecret),
    p_auth_user_id: user.id,
  });

  if (error) {
    console.error('[api/activate/claim] RPC failed:', error.message);
    return NextResponse.json(
      { error: 'Could not activate card right now. Please try again.' },
      { status: 503 }
    );
  }

  const result = data as {
    success?: boolean;
    error?: string;
    slug?: string;
    profile_id?: string;
  } | null;

  if (!result?.success) {
    return NextResponse.json(
      { error: result?.error || 'Card could not be verified.' },
      { status: 400 }
    );
  }

  const response = NextResponse.json({
    success: true,
    slug: result.slug,
    profileId: result.profile_id,
  });

  response.cookies.set('pulse_activation_request', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });

  return response;
}
