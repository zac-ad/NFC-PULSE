// app/api/admin/users/route.ts
// Auth: requireAdmin() — authentication + Origin check
// Authz: destructive admin action — removes the app account, auth identity,
// releases every owned card, clears viewer sessions, and removes profile media.
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { requireAdmin } from '@/lib/requireAdmin';
import { generateActivationSecret, hashActivationSecret } from '@/lib/activationSecret';

export async function DELETE(request: Request) {
  const check = await requireAdmin(request);
  if (!check.ok) return check.response;

  let body: { account_id?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const { account_id } = body;
  if (!account_id) {
    return NextResponse.json({ error: 'account_id is required.' }, { status: 400 });
  }

  const { data: account, error: accountError } = await supabaseAdmin
    .from('accounts')
    .select('id, email, auth_user_id')
    .eq('id', account_id)
    .maybeSingle();

  if (accountError) {
    console.error('[admin/users DELETE] account lookup:', accountError.message);
    return NextResponse.json({ error: 'Could not verify account.' }, { status: 500 });
  }
  if (!account) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  }

  const { data: profiles, error: profilesError } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('account_id', account_id);

  if (profilesError) {
    console.error('[admin/users DELETE] profile lookup:', profilesError.message);
    return NextResponse.json({ error: 'Could not load account profiles.' }, { status: 500 });
  }

  const profileIds = (profiles || []).map(profile => profile.id);

  // Remove private profile media before deleting the profile rows. The bucket
  // is private, and leaving old media behind would retain deleted user data.
  for (const profileId of profileIds) {
    const { data: media, error: mediaListError } = await supabaseAdmin.storage
      .from('profile-media')
      .list(profileId, { limit: 1000 });

    if (mediaListError) {
      console.error('[admin/users DELETE] media lookup:', mediaListError.message);
      return NextResponse.json({ error: 'Could not clean up profile media.' }, { status: 500 });
    }

    const paths = (media || [])
      .filter(item => item.name)
      .map(item => `${profileId}/${item.name}`);

    if (paths.length > 0) {
      const { error: mediaDeleteError } = await supabaseAdmin.storage
        .from('profile-media')
        .remove(paths);

      if (mediaDeleteError) {
        console.error('[admin/users DELETE] media removal:', mediaDeleteError.message);
        return NextResponse.json({ error: 'Could not clean up profile media.' }, { status: 500 });
      }
    }
  }

  // Release every card owned by this account or any of its profiles. Generate a
  // fresh activation secret for each card and clear all user-specific
  // lifecycle state. NFC protection fields are intentionally untouched:
  // deleting a user must not change the physical NTAG21x state.
  const cardsById = new Map<string, { id: string; card_code: string }>();

  const { data: accountCards, error: accountCardsError } = await supabaseAdmin
    .from('hardware_cards')
    .select('id, card_code')
    .eq('account_id', account_id);

  if (accountCardsError) {
    console.error('[admin/users DELETE] account card lookup:', accountCardsError.message);
    return NextResponse.json({ error: 'Could not load assigned cards.' }, { status: 500 });
  }
  for (const c of accountCards || []) cardsById.set(c.id, c);

  if (profileIds.length > 0) {
    const { data: cards, error: cardsError } = await supabaseAdmin
      .from('hardware_cards')
      .select('id, card_code')
      .in('profile_id', profileIds);

    if (cardsError) {
      console.error('[admin/users DELETE] card lookup:', cardsError.message);
      return NextResponse.json({ error: 'Could not load assigned cards.' }, { status: 500 });
    }
    for (const c of cards || []) cardsById.set(c.id, c);
  }

  const releasedCards: { card_code: string; activationSecret: string }[] = [];

  for (const card of cardsById.values()) {
    const activationSecret = generateActivationSecret();

    const { error: sessionsError } = await supabaseAdmin
      .from('viewer_sessions')
      .delete()
      .eq('card_id', card.id);

    if (sessionsError) {
      console.error('[admin/users DELETE] viewer session cleanup:', sessionsError.message);
      return NextResponse.json({ error: 'Could not clear card sessions.' }, { status: 500 });
    }

    const { error: releaseError } = await supabaseAdmin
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
        activation_secret_hash: hashActivationSecret(activationSecret),
        activation_secret_issued_at: new Date().toISOString(),
      })
      .eq('id', card.id);

    if (releaseError) {
      console.error('[admin/users DELETE] card release:', releaseError.message);
      return NextResponse.json({ error: 'Could not release assigned card.' }, { status: 500 });
    }

    releasedCards.push({ card_code: card.card_code, activationSecret });
  }

  const { error: accountDeleteError } = await supabaseAdmin
    .from('accounts')
    .delete()
    .eq('id', account_id);

  if (accountDeleteError) {
    console.error('[admin/users DELETE] account deletion:', accountDeleteError.message);
    return NextResponse.json({ error: 'Could not delete account.' }, { status: 500 });
  }

  // Delete the linked Supabase Auth identity directly via auth_user_id when available,
  // falling back to a paginated Auth scan only for legacy rows without auth_user_id.
  let authUserIdToDelete: string | null = account.auth_user_id || null;

  if (!authUserIdToDelete) {
    const normalizedEmail = account.email.trim().toLowerCase();
    const perPage = 200;
    for (let page = 1; page <= 50; page += 1) {
      const { data: authUsers, error: authLookupError } = await supabaseAdmin.auth.admin.listUsers({
        page,
        perPage,
      });

      if (authLookupError) {
        console.error('[admin/users DELETE] auth lookup:', authLookupError.message);
        return NextResponse.json(
          { error: 'Account data was removed, but the login identity could not be cleaned up. Please remove the Auth user manually.' },
          { status: 500 }
        );
      }

      const batch = authUsers.users || [];
      const match = batch.find(user => user.email?.trim().toLowerCase() === normalizedEmail);
      if (match) {
        authUserIdToDelete = match.id;
        break;
      }
      if (batch.length < perPage) break;
    }
  }

  const authUser = authUserIdToDelete ? { id: authUserIdToDelete } : null;

  if (authUser) {
    const { error: authDeleteError } = await supabaseAdmin.auth.admin.deleteUser(authUser.id);

    if (authDeleteError) {
      console.error('[admin/users DELETE] auth deletion:', authDeleteError.message);
      return NextResponse.json(
        { error: 'Account data was removed, but the login identity could not be deleted. Please retry the Auth cleanup manually.' },
        { status: 500 }
      );
    }
  }

  await supabaseAdmin.from('admin_actions').insert({
    action: 'DELETE_USER',
    card_code: null,
    detail: `Account ${account_id} (${account.email}) deleted by admin session ${check.session.id}. Assigned cards released and login identity removed.`,
  });

  return NextResponse.json({ success: true, releasedCards });
}
