// app/api/profile/route.ts
// All dashboard writes go through here using the service role key.
// The user's Supabase session JWT is verified server-side — no RLS needed.
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { createClient } from '@supabase/supabase-js';
import { canonicalProfileMediaUrl, signedProfileMediaUrl } from '@/lib/profileMedia';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function getAuthUser(request: Request): Promise<{ id: string; email: string } | null> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
  const { data: { user } } = await client.auth.getUser(token);
  if (!user?.id || !user.email) return null;
  return { id: user.id, email: user.email.trim().toLowerCase() };
}

async function safeSignMedia(url: string | null | undefined): Promise<string> {
  if (!url?.trim()) return '';
  try {
    return await signedProfileMediaUrl(url, 3600);
  } catch (err) {
    console.error('[api/profile] failed to sign media:', err instanceof Error ? err.message : err);
    return '';
  }
}

// GET — load profiles + links for the logged-in user
export async function GET(request: Request) {
  const authUser = await getAuthUser(request);
  if (!authUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const userEmail = authUser.email;

  let { data: account } = await supabaseAdmin
    .from('accounts').select('id, email').eq('email', userEmail).eq('deletion_status', 'ACTIVE').maybeSingle();

  if (!account) {
    const { data: anyAccount } = await supabaseAdmin
      .from('accounts').select('id, deletion_status').eq('email', userEmail).maybeSingle();
    if (anyAccount && anyAccount.deletion_status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Account unavailable' }, { status: 403 });
    }
    const { data: created, error: createError } = await supabaseAdmin
      .from('accounts')
      .insert({ email: userEmail, auth_user_id: authUser.id, deletion_status: 'ACTIVE' })
      .select('id, email')
      .single();
    if (createError || !created) {
      console.error('[api/profile GET] account creation failed:', createError?.message);
      return NextResponse.json({ error: 'Could not initialize account.' }, { status: 500 });
    }
    account = created;
  }

  const { data: profiles } = await supabaseAdmin
    .from('profiles').select('*').eq('account_id', account.id);

  const resolvedProfiles = await Promise.all((profiles || []).map(async (profile) => ({
    ...profile,
    avatar_url: await safeSignMedia(profile.avatar_url),
    banner_url: await safeSignMedia(profile.banner_url),
  })));

  return NextResponse.json({ profiles: resolvedProfiles, account });
}

// POST — create a new profile (Personal or Professional) for the logged-in account
export async function POST(request: Request) {
  const authUser = await getAuthUser(request);
  if (!authUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const userEmail = authUser.email;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const profileType = String(body.profile_type || '').trim().toUpperCase();
  const fullName = String(body.full_name || '').trim();
  const slug = String(body.slug || '').trim().toLowerCase().replace(/\s+/g, '-');

  if (profileType !== 'PROFESSIONAL' && profileType !== 'PERSONAL') {
    return NextResponse.json({ error: 'Invalid profile type.' }, { status: 400 });
  }
  if (fullName.length < 2 || fullName.length > 120) {
    return NextResponse.json({ error: 'Display name must be between 2 and 120 characters.' }, { status: 400 });
  }
  if (slug.length < 2 || slug.length > 50 || !SLUG_RE.test(slug)) {
    return NextResponse.json({ error: 'URL slug must be 2–50 lowercase letters, numbers, or hyphens.' }, { status: 400 });
  }

  const { data: account } = await supabaseAdmin
    .from('accounts').select('id').eq('email', userEmail).eq('deletion_status', 'ACTIVE').maybeSingle();
  if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 });

  const { data: created, error } = await supabaseAdmin
    .from('profiles')
    .insert({
      account_id: account.id,
      profile_type: profileType,
      full_name: fullName,
      slug,
      title: String(body.title || '').trim().slice(0, 120),
      company: String(body.company || '').trim().slice(0, 120),
      bio: String(body.bio || '').trim().slice(0, 500),
      phone: String(body.phone || '').trim().slice(0, 40),
      email: String(body.email || userEmail).trim().slice(0, 254),
      is_active: body.is_active !== false,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      const msg = error.message.includes('slug')
        ? 'That URL slug is already taken. Try a different one.'
        : `You already have a ${profileType.toLowerCase()} profile.`;
      return NextResponse.json({ error: msg }, { status: 409 });
    }
    console.error('[api/profile POST] insert failed:', error.message);
    return NextResponse.json({ error: 'Could not create profile.' }, { status: 500 });
  }

  return NextResponse.json({ success: true, profile: created }, { status: 201 });
}

// PATCH — update a profile
// SECURITY: explicit allowlist prevents mass-assignment of protected columns
// (account_id, profile_type, created_at, etc.) even via supabaseAdmin.
export async function PATCH(request: Request) {
  const authUser = await getAuthUser(request);
  if (!authUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const userEmail = authUser.email;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const profileId = typeof body.profileId === 'string' ? body.profileId.trim() : '';
  if (!profileId) return NextResponse.json({ error: 'profileId required' }, { status: 400 });

  // Verify the profile belongs to this user
  const { data: account } = await supabaseAdmin
    .from('accounts').select('id').eq('email', userEmail).eq('deletion_status', 'ACTIVE').maybeSingle();
  if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 });

  const { data: profile } = await supabaseAdmin
    .from('profiles').select('id').eq('id', profileId).eq('account_id', account.id).maybeSingle();
  if (!profile) return NextResponse.json({ error: 'Profile not found' }, { status: 404 });

  // Only these fields may be updated by the client — everything else is ignored.
  const allowedFields = [
    'full_name', 'title', 'company', 'bio', 'phone', 'email',
    'slug', 'avatar_url', 'banner_url', 'is_active',
  ] as const;

  type AllowedField = typeof allowedFields[number];

  const fields: Partial<Record<AllowedField, unknown>> = {};
  for (const key of allowedFields) {
    if (key in body) {
      fields[key] = body[key];
    }
  }

  if ('slug' in fields) {
    const cleanSlug = String(fields.slug || '').trim().toLowerCase().replace(/\s+/g, '-');
    if (cleanSlug.length < 2 || cleanSlug.length > 50 || !SLUG_RE.test(cleanSlug)) {
      return NextResponse.json(
        { error: 'URL slug must be 2–50 lowercase letters, numbers, or hyphens.' },
        { status: 400 }
      );
    }
    fields.slug = cleanSlug;
  }

  if ('full_name' in fields) {
    const cleanName = String(fields.full_name || '').trim();
    if (cleanName.length < 2 || cleanName.length > 120) {
      return NextResponse.json(
        { error: 'Display name must be between 2 and 120 characters.' },
        { status: 400 }
      );
    }
    fields.full_name = cleanName;
  }

  if ('title' in fields) fields.title = String(fields.title ?? '').trim().slice(0, 120);
  if ('company' in fields) fields.company = String(fields.company ?? '').trim().slice(0, 120);
  if ('bio' in fields) fields.bio = String(fields.bio ?? '').trim().slice(0, 500);
  if ('phone' in fields) fields.phone = String(fields.phone ?? '').trim().slice(0, 40);
  if ('email' in fields) {
    const cleanEmailField = String(fields.email ?? '').trim().slice(0, 254);
    if (cleanEmailField && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmailField)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }
    fields.email = cleanEmailField;
  }
  if ('is_active' in fields) {
    if (typeof fields.is_active !== 'boolean') {
      return NextResponse.json({ error: 'Invalid visibility value.' }, { status: 400 });
    }
  }

  try {
    if ('avatar_url' in fields && typeof fields.avatar_url === 'string') {
      fields.avatar_url = canonicalProfileMediaUrl(fields.avatar_url, profileId);
    }
    if ('banner_url' in fields && typeof fields.banner_url === 'string') {
      fields.banner_url = canonicalProfileMediaUrl(fields.banner_url, profileId);
    }
  } catch {
    return NextResponse.json({ error: 'Invalid profile media URL.' }, { status: 400 });
  }

  if (Object.keys(fields).length === 0) {
    return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
  }

  const { error } = await supabaseAdmin
    .from('profiles').update(fields).eq('id', profileId);

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'That URL slug is already taken. Try a different one.' }, { status: 409 });
    }
    console.error('[api/profile PATCH] update failed:', error.message);
    return NextResponse.json({ error: 'Could not save profile.' }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
