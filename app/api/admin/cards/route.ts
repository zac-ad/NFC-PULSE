// app/api/admin/cards/route.ts
// Auth: requireAdmin() — authentication + Origin check on mutations
// Authz: service_role only; anon/authenticated cannot reach supabaseAdmin
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { requireAdmin } from '@/lib/requireAdmin';
import { generateCardCode } from '@/lib/cardCode';
import { generateActivationSecret, hashActivationSecret } from '@/lib/activationSecret';

export async function GET(request: Request) {
  const check = await requireAdmin(request, { skipOriginCheck: true });
  if (!check.ok) return check.response;

  const { data, error } = await supabaseAdmin
    .from('hardware_cards')
    .select(
      'id, card_code, status, profile_id, account_id, active_mode, activated_at, created_at, org_id, tap_count, pending_card_code, pending_card_code_created_at, activation_secret_issued_at, nfc_protection_status, nfc_password_issued_at, nfc_protected_at, profiles(full_name, email, slug, account_id)'
    )
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[admin/cards GET]', error.message);
    return NextResponse.json({ error: 'Could not load cards.' }, { status: 500 });
  }
  return NextResponse.json({ cards: data });
}

export async function POST(request: Request) {
  const check = await requireAdmin(request);
  if (!check.ok) return check.response;

  // Card codes are credentials. They must be generated server-side with
  // cryptographically secure randomness; callers cannot choose or predict them.
  const code = generateCardCode();
  const activationSecret = generateActivationSecret();

  const { data, error } = await supabaseAdmin
    .from('hardware_cards')
    .insert({
      card_code: code,
      status: 'UNCLAIMED',
      activation_secret_hash: hashActivationSecret(activationSecret),
      activation_secret_issued_at: new Date().toISOString(),
    })
    .select('id, card_code')
    .single();

  if (error) {
    console.error('[admin/cards POST]', error.message);
    return NextResponse.json(
      { error: 'Could not register card. Please try again.' },
      { status: 500 }
    );
  }

  await supabaseAdmin.from('admin_actions').insert({
    action: 'REGISTER_CARD',
    card_code: code,
    detail: `Registered via admin panel (session: ${check.session.id})`,
  });

  return NextResponse.json({ success: true, card: data, activationSecret });
}

export async function PATCH(request: Request) {
  const check = await requireAdmin(request);
  if (!check.ok) return check.response;

  let body: { card_id?: string; action?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const { card_id, action } = body;
  if (!card_id || !action) {
    return NextResponse.json({ error: 'card_id and action are required.' }, { status: 400 });
  }

  const { data: card } = await supabaseAdmin
    .from('hardware_cards')
    .select('id, card_code, status, profile_id')
    .eq('id', card_id)
    .maybeSingle();

  if (!card) return NextResponse.json({ error: 'Card not found.' }, { status: 404 });

  if (action === 'disable') {
    if (card.status === 'UNCLAIMED') {
      return NextResponse.json({ error: 'Cannot disable an unclaimed card.' }, { status: 409 });
    }
    const { error: sessionsError } = await supabaseAdmin
      .from('viewer_sessions')
      .delete()
      .eq('card_id', card_id);
    if (sessionsError) {
      console.error('[admin/cards PATCH disable] session cleanup:', sessionsError.message);
    }
    const { error } = await supabaseAdmin
      .from('hardware_cards').update({ status: 'DEACTIVATED' }).eq('id', card_id);
    if (error) return NextResponse.json({ error: 'Could not disable card.' }, { status: 500 });
    await supabaseAdmin.from('admin_actions').insert({
      action: 'DISABLE_CARD',
      card_code: card.card_code,
      detail: `Disabled by admin session ${check.session.id}`,
    });
    return NextResponse.json({ success: true, status: 'DEACTIVATED' });
  }

  if (action === 'enable') {
    const nextStatus = card.profile_id ? 'ACTIVE' : 'UNCLAIMED';
    const { error } = await supabaseAdmin
      .from('hardware_cards').update({ status: nextStatus }).eq('id', card_id);
    if (error) return NextResponse.json({ error: 'Could not enable card.' }, { status: 500 });
    await supabaseAdmin.from('admin_actions').insert({
      action: 'ENABLE_CARD',
      card_code: card.card_code,
      detail: `Enabled by admin session ${check.session.id}`,
    });
    return NextResponse.json({ success: true, status: nextStatus });
  }

  if (action === 'release') {
    const activationSecret = generateActivationSecret();

    const { error: sessionsError } = await supabaseAdmin
      .from('viewer_sessions')
      .delete()
      .eq('card_id', card_id);

    if (sessionsError) {
      console.error('[admin/cards release] viewer session cleanup:', sessionsError.message);
      return NextResponse.json({ error: 'Could not clear card sessions.' }, { status: 500 });
    }

    const { error } = await supabaseAdmin
      .from('hardware_cards')
      .update({
        status: 'UNCLAIMED',
        profile_id: null,
        account_id: null,
        active_mode: null,
        activated_at: null,
        tap_count: 0,
        pending_card_code: null,
        pending_card_code_created_at: null,
        org_id: null,
        employee_name: null,
        employee_title: null,
        email: null,
        activation_secret_hash: hashActivationSecret(activationSecret),
        activation_secret_issued_at: new Date().toISOString(),
      })
      .eq('id', card_id);
    if (error) return NextResponse.json({ error: 'Could not release card.' }, { status: 500 });
    await supabaseAdmin.from('admin_actions').insert({
      action: 'RELEASE_CARD',
      card_code: card.card_code,
      detail: `Released by admin session ${check.session.id}`,
    });
    return NextResponse.json({ success: true, status: 'UNCLAIMED', activationSecret });
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
