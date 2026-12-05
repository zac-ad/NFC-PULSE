import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { createSupabaseServerClient } from '@/lib/supabaseServerAuth';
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { createHash, randomBytes } from 'crypto';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const INACTIVITY_MINUTES = 30;

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const h = await headers();
  const resolvedParams = await params;
  const cardCode = resolvedParams.code?.trim().toUpperCase();

  if (!cardCode) return NextResponse.redirect(new URL('/card-disabled', request.url));

  // Rate limit: 20 taps per client IP per minute.
  // Use the shared client-IP parser so this route cannot accidentally diverge
  // from the other protected endpoints.
  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`tap:${ip}`, 20, 60);
  if (!allowed) return NextResponse.redirect(new URL('/card-disabled', request.url));

  const { data: card } = await supabaseAdmin
    .from('hardware_cards')
    .select('*, profiles(*)')
    .eq('card_code', cardCode)
    .single();

  if (!card || card.status === 'UNCLAIMED') return NextResponse.redirect(new URL(`/activate?code=${cardCode}`, request.url));
  if (card.status === 'DEACTIVATED') return NextResponse.redirect(new URL('/card-disabled', request.url));
  if (card.status === 'LOCKED') return NextResponse.redirect(new URL('/card-disabled', request.url));

  if (card.status === 'ACTIVE' && card.profile_id) {

    // ── Owner check ──────────────────────────────────────────────────────────
    // If the tapping phone already has a PULSE login session belonging to
    // the card's owner, send them to their dashboard instead of the public
    // profile — and skip tap logging (owner checking their own card is not
    // a real visitor tap). Falls back to normal flow silently on any error.
    let isOwner = false;
    try {
      const supabaseServerAuth = await createSupabaseServerClient();
      const { data: { user } } = await supabaseServerAuth.auth.getUser();

      if (user?.email) {
        const normalizedEmail = user.email.trim().toLowerCase();
        const { data: account } = await supabaseAdmin
          .from('accounts')
          .select('id')
          .eq('email', normalizedEmail)
          .maybeSingle();

        isOwner = !!(account && (account.id === card.account_id || account.id === card.profiles?.account_id));
      }
    } catch (err) {
      console.error('Owner check failed, falling back to normal tap flow:', err);
    }

    if (isOwner) return NextResponse.redirect(new URL('/dashboard', request.url));

    // ── Tap analytics ────────────────────────────────────────────────────────
    const city    = decodeURIComponent(h.get('x-vercel-ip-city')    || 'Unknown');
    const region  = decodeURIComponent(h.get('x-vercel-ip-region')  || 'Unknown');
    const country = h.get('x-vercel-ip-country') || 'PH';
    const tapIp   = ip;
    const ua      = h.get('user-agent') || '';

    const { error: tapRecordError } = await supabaseAdmin.rpc('record_card_tap', {
      p_card_id: card.id,
      p_profile_id: card.profile_id,
      p_ip_address: tapIp,
      p_city: city,
      p_region: region,
      p_country: country,
      p_user_agent: ua,
    });

    if (tapRecordError) {
      console.error('[tap] atomic telemetry recording failed:', tapRecordError.message);
    }

    // ── Viewer session ───────────────────────────────────────────────────────
    // Create a short-lived viewer session server-side. The bearer token is
    // stored only in an HttpOnly cookie; it is never placed in the URL.
    const profileSlug = card.profiles?.slug;
    if (!profileSlug) return NextResponse.redirect(new URL('/card-disabled', request.url));

    let viewerToken: string | null = null;
    try {
      const token = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const expiresAt = new Date(Date.now() + INACTIVITY_MINUTES * 60 * 1000).toISOString();

      const { error } = await supabaseAdmin.from('viewer_sessions').insert({
        token_hash: tokenHash,
        card_id: card.id,
        expires_at: expiresAt,
      });

      if (error) {
        console.error('[tap] viewer session creation failed:', error.message);
      } else {
        viewerToken = token;
      }
    } catch (err) {
      console.error('[tap] viewer session creation failed:', err);
    }

    if (!viewerToken) return NextResponse.redirect(new URL(`/p/${profileSlug}`, request.url));

    // Commit the HttpOnly __Host- viewer session cookie on a 200 OK document
    // response before navigating to the profile page. iOS Safari / WebKit ITP
    // can drop Set-Cookie headers attached to 307 redirects launched from
    // external NFC tag taps; returning 200 OK with an instant client handoff
    // ensures Safari persists the first-party cookie before /p/[slug] loads.
    // viewerToken is NEVER placed in the URL, HTML, or inline script.
    const targetPath = `/p/${encodeURIComponent(profileSlug)}?session=1`;
    const html = `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><noscript><meta http-equiv="refresh" content="0;url=${targetPath}"/></noscript><title>PULSE</title><style>html,body{margin:0;height:100%;background:#000}</style></head><body><script>setTimeout(function(){window.location.replace(${JSON.stringify(targetPath)});},40);</script></body></html>`;

    const response = new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
    response.cookies.set('__Host-pulse_viewer_session', viewerToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: INACTIVITY_MINUTES * 60,
    });
    return response;
  }

  return NextResponse.redirect(new URL('/card-disabled', request.url));
}
