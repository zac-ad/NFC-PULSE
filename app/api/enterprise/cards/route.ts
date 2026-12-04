import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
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

  const code = cardCode.toUpperCase().trim();

  // SECURITY: inspect the card before updating it. An organization may claim
  // only an unclaimed card, or update a card already owned by that same org.
  // A normal PULSE card has org_id = NULL, so checking only org_id previously
  // allowed enterprise login holders to take over an already-ACTIVE personal card.
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('hardware_cards')
    .select('id, card_code, status, org_id')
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

  let updateQuery = supabaseAdmin
    .from('hardware_cards')
    .update({
      status: nextStatus,
      employee_name: employeeName,
      employee_title: employeeTitle || null,
      email: employeeEmail,
      org_id: orgId,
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
