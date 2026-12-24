import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import { randomBytes } from 'crypto';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { verifyOrgSessionCookieValue, COOKIE_NAME } from '@/lib/orgSession';

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  const allowed = [
    process.env.NEXT_PUBLIC_SITE_URL,
    'https://nfc-pulse-wine.vercel.app',
  ].filter((value): value is string => Boolean(value));
  if (process.env.NODE_ENV !== 'production') {
    allowed.push('http://localhost:3000');
  }
  return allowed.some((allowedOrigin) => origin === allowedOrigin);
}

async function requireOrgId(): Promise<string | null> {
  const cookieStore = await cookies();
  return verifyOrgSessionCookieValue(cookieStore.get(COOKIE_NAME)?.value);
}

export async function GET() {
  const orgId = await requireOrgId();
  if (!orgId) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  const { data, error } = await supabaseAdmin
    .from('hardware_cards')
    .select('id, card_code, status, employee_name, employee_title, email, tap_count, org_id, created_at')
    .eq('org_id', orgId)
    .order('card_code', { ascending: true });
  if (error) return NextResponse.json({ error: 'Failed to load cards.' }, { status: 500 });
  return NextResponse.json({ cards: data });
}

function buildBaseSlug(name: string, email: string): string {
  const seed = (name || email.split('@')[0] || 'member')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return seed.length >= 2 ? seed : 'pulse-member';
}

export async function POST(request: Request) {
  const headerStore = await headers();
  if (!isAllowedOrigin(headerStore.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const orgId = await requireOrgId();
  if (!orgId) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  let body: { cardCode?: string; employeeName?: string; employeeTitle?: string; employeeEmail?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const { cardCode, employeeName, employeeTitle, employeeEmail } = body;
  if (!cardCode || !employeeName || !employeeEmail) {
    return NextResponse.json({ error: 'Missing required fields.' }, { status: 400 });
  }

  const cleanName = employeeName.trim().slice(0, 120);
  const cleanTitle = (employeeTitle || '').trim().slice(0, 120);
  const cleanEmail = employeeEmail.trim().toLowerCase().slice(0, 254);
  if (cleanName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return NextResponse.json({ error: 'Please provide a valid employee name and email.' }, { status: 400 });
  }

  const code = cardCode.toUpperCase().trim();

  // SECURITY: inspect the card before updating it. An organization may claim
  // only an unclaimed card, or update a card already owned by that same org.
  // A normal PULSE card has org_id = NULL, so checking only org_id previously
  // allowed enterprise login holders to take over an already-ACTIVE personal card.
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('hardware_cards')
    .select('id, card_code, status, org_id, profile_id, account_id')
    .eq('card_code', code)
    .maybeSingle();

  if (lookupError) {
    console.error('[enterprise/cards POST] card lookup failed:', lookupError.message);
    return NextResponse.json({ error: 'Could not verify card.' }, { status: 500 });
  }

  if (!existing) {
    return NextResponse.json({ error: 'Card not found.' }, { status: 404 });
  }

  const sameOrg = existing.org_id === orgId;

  if (!sameOrg && existing.org_id !== null) {
    return NextResponse.json({ error: 'Card not found or belongs to another org.' }, { status: 404 });
  }

  if (!sameOrg && existing.status !== 'UNCLAIMED') {
    return NextResponse.json(
      { error: 'Card is already assigned and cannot be claimed by this organization.' },
      { status: 409 }
    );
  }

  // Do not let this endpoint silently unlock a card that the same org locked.
  // New unclaimed cards become ACTIVE when assigned; existing org cards keep
  // their current status.
  const nextStatus = sameOrg ? existing.status : 'ACTIVE';

  if (nextStatus === 'DEACTIVATED') {
    return NextResponse.json(
      { error: 'A deactivated card cannot be assigned or updated here.' },
      { status: 409 }
    );
  }

  // Ensure the card has a linked live PROFESSIONAL profile so /t/[code] opens the
  // employee's digital card instead of falling through to /card-disabled.
  const { data: org } = await supabaseAdmin
    .from('organizations')
    .select('name')
    .eq('id', orgId)
    .maybeSingle();
  const companyName = org?.name || '';

  let linkedAccountId: string | null = existing.account_id || null;
  let linkedProfileId: string | null = existing.profile_id || null;

  if (linkedProfileId) {
    await supabaseAdmin
      .from('profiles')
      .update({
        full_name: cleanName,
        title: cleanTitle,
        company: companyName,
        email: cleanEmail,
      })
      .eq('id', linkedProfileId);
  } else {
    const { data: existingAccount } = await supabaseAdmin
      .from('accounts')
      .select('id, deletion_status')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (existingAccount && existingAccount.deletion_status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Employee account is unavailable.' }, { status: 409 });
    }

    if (existingAccount) {
      linkedAccountId = existingAccount.id;
    } else {
      const { data: newAccount, error: accErr } = await supabaseAdmin
        .from('accounts')
        .insert({ email: cleanEmail, deletion_status: 'ACTIVE' })
        .select('id')
        .single();
      if (accErr || !newAccount) {
        console.error('[enterprise/cards POST] account provision failed:', accErr?.message);
        return NextResponse.json({ error: 'Could not provision employee account.' }, { status: 500 });
      }
      linkedAccountId = newAccount.id;
    }

    const { data: existingPro } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('account_id', linkedAccountId)
      .eq('profile_type', 'PROFESSIONAL')
      .maybeSingle();

    if (existingPro) {
      linkedProfileId = existingPro.id;
      await supabaseAdmin
        .from('profiles')
        .update({
          full_name: cleanName,
          title: cleanTitle,
          company: companyName,
          email: cleanEmail,
          is_active: true,
        })
        .eq('id', linkedProfileId);
    } else {
      const baseSlug = buildBaseSlug(cleanName, cleanEmail);
      const { data: slugTaken } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('slug', baseSlug)
        .maybeSingle();
      const candidateSlug = slugTaken
        ? `${baseSlug}-${randomBytes(3).toString('hex')}`
        : baseSlug;

      const { data: newProfile, error: profErr } = await supabaseAdmin
        .from('profiles')
        .insert({
          account_id: linkedAccountId,
          profile_type: 'PROFESSIONAL',
          full_name: cleanName,
          title: cleanTitle,
          company: companyName,
          email: cleanEmail,
          slug: candidateSlug,
          is_active: true,
        })
        .select('id')
        .single();
      if (profErr || !newProfile) {
        console.error('[enterprise/cards POST] profile provision failed:', profErr?.message);
        return NextResponse.json({ error: 'Could not provision employee profile.' }, { status: 500 });
      }
      linkedProfileId = newProfile.id;
    }
  }

  let updateQuery = supabaseAdmin
    .from('hardware_cards')
    .update({
      status: nextStatus,
      employee_name: cleanName,
      employee_title: cleanTitle || null,
      email: cleanEmail,
      org_id: orgId,
      profile_id: linkedProfileId,
      account_id: linkedAccountId,
      active_mode: 'PROFESSIONAL',
      ...(!sameOrg ? { activated_at: new Date().toISOString(), activation_secret_hash: null, activation_secret_issued_at: null } : {}),
    })
    .eq('id', existing.id);

  // Repeat the ownership/state condition in the UPDATE so a concurrent request
  // cannot turn the initial lookup into a stale authorization decision.
  updateQuery = sameOrg
    ? updateQuery.eq('org_id', orgId)
    : updateQuery.is('org_id', null).eq('status', 'UNCLAIMED');

  const { data, error } = await updateQuery
    .select('id, card_code, status, employee_name, employee_title, email, tap_count, org_id, created_at')
    .maybeSingle();

  if (error) {
    console.error('[enterprise/cards POST] card update failed:', error.message);
    return NextResponse.json({ error: 'Could not update card.' }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ error: 'Card could not be updated.' }, { status: 409 });
  }

  return NextResponse.json({ success: true, card: data });
}
