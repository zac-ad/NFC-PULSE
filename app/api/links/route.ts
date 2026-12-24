// app/api/links/route.ts
// Profile links CRUD — service role, session-verified
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { createClient } from '@supabase/supabase-js';
import { canonicalProfileMediaUrl, signedProfileMediaUrl } from '@/lib/profileMedia';

function normalizeSafeLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.includes('://') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
      ? null
      : `https://${trimmed}`;
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function getUserEmail(request: Request): Promise<string | null> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
  const { data: { user } } = await client.auth.getUser(token);
  return user?.email ? user.email.trim().toLowerCase() : null;
}

async function verifyProfileOwnership(email: string, profileId: string): Promise<boolean> {
  const { data: account } = await supabaseAdmin
    .from('accounts').select('id').eq('email', email).eq('deletion_status', 'ACTIVE').maybeSingle();
  if (!account) return false;
  const { data: profile } = await supabaseAdmin
    .from('profiles').select('id').eq('id', profileId).eq('account_id', account.id).maybeSingle();
  return !!profile;
}

// GET — load links for an owned profile, signing private QR media.
export async function GET(request: Request) {
  const email = await getUserEmail(request);
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const profileId = new URL(request.url).searchParams.get('profileId');
  if (!profileId) return NextResponse.json({ error: 'profileId required' }, { status: 400 });

  const owns = await verifyProfileOwnership(email, profileId);
  if (!owns) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { data, error } = await supabaseAdmin
    .from('profile_links')
    .select('*')
    .eq('profile_id', profileId)
    .order('position', { ascending: true });

  if (error) {
    console.error('[api/links GET] lookup failed:', error.message);
    return NextResponse.json({ error: 'Could not load links.' }, { status: 500 });
  }

  const links = await Promise.all((data || []).map(async (link) => {
    if (link.type !== 'qr') return link;
    try {
      return { ...link, url: await signedProfileMediaUrl(link.url, 3600) };
    } catch (err) {
      console.error('[api/links GET] QR signing failed:', err instanceof Error ? err.message : err);
      return { ...link, url: '' };
    }
  }));

  return NextResponse.json({ links });
}

// POST — add a link or QR
export async function POST(request: Request) {
  const email = await getUserEmail(request);
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const profile_id = typeof body.profile_id === 'string' ? body.profile_id.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  const type = body.type === 'qr' ? 'qr' : 'link';
  const position = typeof body.position === 'number' && Number.isFinite(body.position) ? body.position : 0;
  const visibility = body.visibility;

  if (!profile_id || !title || !url || title.length > 100) {
    return NextResponse.json({ error: 'Please provide a valid title and URL.' }, { status: 400 });
  }

  const owns = await verifyProfileOwnership(email, profile_id);
  if (!owns) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const normalizedVisibility = type === 'qr' ? 'tap' : (visibility === 'tap' ? 'tap' : 'public');
  let storedUrl: string;
  if (type === 'qr') {
    try {
      storedUrl = canonicalProfileMediaUrl(url, profile_id);
    } catch {
      return NextResponse.json({ error: 'Invalid QR image URL.' }, { status: 400 });
    }
  } else {
    const safeUrl = normalizeSafeLinkUrl(url);
    if (!safeUrl) {
      return NextResponse.json({ error: 'Please enter a valid http:// or https:// link.' }, { status: 400 });
    }
    storedUrl = safeUrl;
  }

  const { data, error } = await supabaseAdmin
    .from('profile_links')
    .insert({ profile_id, title, url: storedUrl, type, position, visibility: normalizedVisibility })
    .select().single();

  if (error) {
    console.error('[api/links POST] insert failed:', error.message);
    return NextResponse.json({ error: 'Could not save link.' }, { status: 500 });
  }

  let responseLink = data;
  if (data && data.type === 'qr') {
    try {
      responseLink = { ...data, url: await signedProfileMediaUrl(data.url, 3600) };
    } catch (signErr) {
      console.error('[api/links POST] QR signing failed:', signErr instanceof Error ? signErr.message : signErr);
    }
  }
  return NextResponse.json({ link: responseLink });
}


// PATCH — change a link's visibility
export async function PATCH(request: Request) {
  const email = await getUserEmail(request);
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { linkId?: string; profileId?: string; visibility?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { linkId, profileId, visibility } = body;
  if (!linkId || !profileId || !visibility || !['public', 'tap'].includes(visibility)) {
    return NextResponse.json({ error: 'Missing or invalid fields' }, { status: 400 });
  }

  const owns = await verifyProfileOwnership(email, profileId);
  if (!owns) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { data, error } = await supabaseAdmin
    .from('profile_links')
    .update({ visibility })
    .eq('id', linkId)
    .eq('profile_id', profileId)
    .neq('type', 'qr')
    .select()
    .maybeSingle();

  if (error) {
    console.error('[api/links PATCH] update failed:', error.message);
    return NextResponse.json({ error: 'Could not update link.' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'Link not found or access denied' }, { status: 404 });
  return NextResponse.json({ link: data });
}

// DELETE — remove a link
export async function DELETE(request: Request) {
  const email = await getUserEmail(request);
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { linkId?: string; profileId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { linkId, profileId } = body;
  if (!linkId || !profileId) return NextResponse.json({ error: 'Missing fields' }, { status: 400 });

  const owns = await verifyProfileOwnership(email, profileId);
  if (!owns) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  // SECURITY: scope delete to both linkId AND profileId to prevent IDOR.
  // Without .eq('profile_id', profileId) an attacker could delete any link
  // by supplying their own profileId (which passes ownership) + a victim's linkId.
  const { data, error } = await supabaseAdmin
    .from('profile_links')
    .delete()
    .eq('id', linkId)
    .eq('profile_id', profileId)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[api/links DELETE] delete failed:', error.message);
    return NextResponse.json({ error: 'Could not remove link.' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'Link not found or access denied' }, { status: 404 });
  return NextResponse.json({ success: true });
}
