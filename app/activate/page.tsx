'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabaseBrowser';

// Slug rules: lowercase letters, numbers, hyphens only. No leading/trailing hyphens.
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')   // replace invalid chars with hyphen
    .replace(/-{2,}/g, '-')         // collapse consecutive hyphens
    .replace(/^-+|-+$/g, '');       // strip leading/trailing hyphens
}

function ActivateContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const codeFromUrl = searchParams.get('code')?.toUpperCase().trim() || '';
  const typeParam = searchParams.get('type')?.toUpperCase();

  const [step, setStep] = useState<1 | 2>(
    typeParam === 'PROFESSIONAL' || typeParam === 'PERSONAL' ? 2 : 1
  );
  const [profileType, setProfileType] = useState<'PROFESSIONAL' | 'PERSONAL' | null>(
    typeParam === 'PROFESSIONAL' || typeParam === 'PERSONAL' ? typeParam : null
  );

  const [cardCode, setCardCode] = useState(codeFromUrl);
  const [activationSecret, setActivationSecret] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [slug, setSlug] = useState('');
  const [slugError, setSlugError] = useState('');
  const [consent, setConsent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendStatus, setResendStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loginLinkSent, setLoginLinkSent] = useState<boolean | null>(null);

  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  // Sync cardCode if URL param arrives late (Suspense boundary)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (codeFromUrl && !cardCode) setCardCode(codeFromUrl);
  }, [codeFromUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.title = 'PULSE | Activate Card';

    const supabase = createSupabaseBrowserClient();
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user?.email && session.access_token) {
        setSessionEmail(session.user.email);
        setAccessToken(session.access_token);
      } else {
        setSessionEmail(null);
        setAccessToken(null);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user?.email && session.access_token) {
        setSessionEmail(session.user.email);
        setAccessToken(session.access_token);
      } else {
        setSessionEmail(null);
        setAccessToken(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleSelectType = (type: 'PROFESSIONAL' | 'PERSONAL') => {
    setProfileType(type);
    setStep(2);
    const params = new URLSearchParams(searchParams.toString());
    params.set('type', type);
    router.replace(`/activate?${params.toString()}`);
  };

  const handleSlugChange = (raw: string) => {
    const cleaned = sanitizeSlug(raw);
    setSlug(cleaned);
    if (!cleaned) {
      setSlugError('');
      return;
    }
    if (cleaned.length < 2) {
      setSlugError('Slug must be at least 2 characters.');
      return;
    }
    if (!SLUG_RE.test(cleaned)) {
      setSlugError('Letters, numbers, and hyphens only.');
      return;
    }
    setSlugError('');
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!cardCode || !activationSecret || !email || !slug || !fullName || !profileType) {
      setMessage({ type: 'error', text: 'Please fill in all fields.' });
      return;
    }
    if (slugError) {
      setMessage({ type: 'error', text: 'Fix your PULSE link before continuing.' });
      return;
    }
    if (!SLUG_RE.test(slug)) {
      setMessage({ type: 'error', text: 'Slug can only contain lowercase letters, numbers, and hyphens.' });
      return;
    }
    if (!consent) {
      setMessage({ type: 'error', text: 'Please agree to the Terms and Privacy Policy to continue.' });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      // Create a pending request only. The card stays unclaimed until email verification.
      const res = await fetch('/api/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardCode: cardCode.trim().toUpperCase(),
          activationSecret: activationSecret.trim(),
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          slug: slug.trim(),
          profileType,
          consent,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: json.error || 'Activation request failed. Please try again.' });
        setLoading(false);
        return;
      }

      setLoginLinkSent(true);
      setResendStatus(null);
      setMessage({
        type: 'success',
        text: json.message || `Check your email at ${email.trim().toLowerCase()} to verify ownership and finish activating your card.`,
      });

    } catch {
      setMessage({ type: 'error', text: 'Something went wrong. Please try again.' });
    }

    setLoading(false);
  };

  const handleResend = async () => {
    if (resending || !cardCode || !activationSecret || !email || !slug || !fullName || !profileType) return;
    setResending(true);
    setResendStatus(null);
    try {
      const res = await fetch('/api/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardCode: cardCode.trim().toUpperCase(),
          activationSecret: activationSecret.trim(),
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          slug: slug.trim(),
          profileType,
          consent,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResendStatus({ type: 'error', text: json.error || 'Could not resend verification email. Please wait a moment and try again.' });
      } else {
        setResendStatus({ type: 'success', text: `Sent a fresh link to ${email.trim().toLowerCase()}.` });
      }
    } catch {
      setResendStatus({ type: 'error', text: 'Connection error. Please try again.' });
    } finally {
      setResending(false);
    }
  };

  const handleInstantClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    if (!cardCode.trim() || !activationSecret.trim()) {
      setClaimError('Please enter both your card code and activation secret.');
      return;
    }

    setClaiming(true);
    setClaimError(null);
    try {
      const res = await fetch('/api/activate/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          cardCode: cardCode.trim().toUpperCase(),
          activationSecret: activationSecret.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setClaimError(json.error || 'Could not pair this card. Check the details and try again.');
        setClaiming(false);
        return;
      }
      if (typeof window !== 'undefined') {
        window.location.replace('/dashboard?activated=1');
      } else {
        router.replace('/dashboard?activated=1');
      }
    } catch {
      setClaimError('Connection error. Please try again.');
      setClaiming(false);
    }
  };

  const handleSignOutForGift = async () => {
    setSigningOut(true);
    setClaimError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      setSessionEmail(null);
      setAccessToken(null);
    } finally {
      setSigningOut(false);
    }
  };

  // ── Instant pairing for already-signed-in users ─────────────────────────────
  if (sessionEmail && accessToken) {
    return (
      <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] font-sans flex flex-col">
        <header className="px-6 pt-8 pb-0 flex items-center justify-between">
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-[#f2f0eb]/35 hover:text-[#f2f0eb]/75 transition-colors">
            <span className="text-[12px] font-mono tracking-wider">← Dashboard</span>
          </Link>
          <span className="text-[11px] font-mono text-[#f2f0eb]/25 tracking-wider">PULSE</span>
        </header>

        <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
          <div className="w-full max-w-sm space-y-7">
            <div className="space-y-2">
              <p className="font-mono text-[10px] text-emerald-400/70 tracking-widest uppercase">Instant Pairing</p>
              <h1 className="font-serif text-3xl text-[#f2f0eb]">Pair card to your account.</h1>
              <p className="text-[14px] text-[#f2f0eb]/45 leading-relaxed">
                Signed in as <span className="text-white font-medium">{sessionEmail}</span>. Enter your packaging activation secret to link this card immediately — no extra email needed.
              </p>
            </div>

            {claimError && (
              <div className="px-4 py-3 rounded-xl bg-red-950/30 border border-red-900/50 text-red-400 text-[13px]" role="alert">
                {claimError}
              </div>
            )}

            <form onSubmit={handleInstantClaim} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="claim-card-code" className="block text-[10px] font-mono text-[#f2f0eb]/30 tracking-widest uppercase">
                  Card code
                </label>
                <input
                  id="claim-card-code"
                  type="text"
                  value={cardCode}
                  onChange={e => setCardCode(e.target.value.toUpperCase())}
                  readOnly={!!codeFromUrl}
                  placeholder="PULSE-..."
                  required
                  className={`w-full bg-[#141414] border border-white/[0.08] rounded-xl px-4 py-3.5 text-[14px] font-mono text-white placeholder:text-white/20 focus:outline-none focus:border-white/25 ${codeFromUrl ? 'opacity-70 cursor-not-allowed' : ''}`}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="claim-activation-secret" className="block text-[10px] font-mono text-[#f2f0eb]/30 tracking-widest uppercase">
                  Activation secret
                </label>
                <input
                  id="claim-activation-secret"
                  type="password"
                  value={activationSecret}
                  onChange={e => setActivationSecret(e.target.value)}
                  placeholder="Paste activation secret from packaging"
                  required
                  autoComplete="off"
                  className="w-full bg-[#141414] border border-white/[0.08] rounded-xl px-4 py-3.5 text-[14px] text-white placeholder:text-white/20 focus:outline-none focus:border-white/25"
                />
              </div>

              <button
                type="submit"
                disabled={claiming}
                aria-busy={claiming}
                className="w-full py-3.5 rounded-xl bg-[#f2f0eb] text-black text-[13px] font-semibold hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {claiming ? 'Activating card…' : 'Activate card now'}
              </button>
            </form>

            <div className="pt-2 text-center border-t border-white/[0.06]">
              <button
                type="button"
                onClick={handleSignOutForGift}
                disabled={signingOut}
                className="text-[12px] text-[#f2f0eb]/40 hover:text-[#f2f0eb]/80 transition-colors disabled:opacity-40"
              >
                {signingOut ? 'Signing out…' : 'Gifting or using another email? Sign out'}
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // ── Step 1: Choose identity type ────────────────────────────────────────────
  if (step === 1) {
    return (
      <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] font-sans flex flex-col">

        <header className="px-6 pt-8 pb-0">
          <Link href="/" className="inline-flex items-center gap-2 text-[#f2f0eb]/30 hover:text-[#f2f0eb]/70 transition-colors">
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M2 12h4l2-6 4 12 3-8 2 2h5" />
            </svg>
            <span className="text-[12px] font-mono tracking-wider">PULSE</span>
          </Link>
        </header>

        <div className="flex-1 flex flex-col items-center justify-center px-6 py-16">
          <div className="w-full max-w-md space-y-10">

            {/* Context — explain why they're here */}
            <div className="space-y-3">
              {codeFromUrl && (
                <p className="font-mono text-[10px] text-[#f2f0eb]/25 tracking-widest uppercase">
                  {codeFromUrl}
                </p>
              )}
              <h1 className="font-serif text-3xl text-[#f2f0eb]">
                {codeFromUrl
                  ? 'This card is ready to activate.'
                  : 'Activate your card.'}
              </h1>
              <p className="text-[14px] text-[#f2f0eb]/40 leading-relaxed">
                Choose which identity this card will carry. You can only pick one per card.
              </p>
            </div>

            {/* Identity picker */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={() => handleSelectType('PROFESSIONAL')}
                className="group p-6 bg-[#141414] border border-white/[0.06] hover:border-white/20 rounded-2xl text-left transition-all duration-200 space-y-6"
              >
                <div className="space-y-1">
                  <p className="font-mono text-[10px] text-[#f2f0eb]/25 tracking-widest uppercase">Professional</p>
                  <p className="text-[14px] text-[#f2f0eb]/70 leading-relaxed">
                    Work identity — LinkedIn, vCard, calendar, portfolio.
                  </p>
                </div>
                <p className="font-mono text-[11px] text-[#f2f0eb]/30 group-hover:text-[#f2f0eb]/60 transition-colors">
                  Select →
                </p>
              </button>

              <button
                onClick={() => handleSelectType('PERSONAL')}
                className="group p-6 bg-[#141414] border border-white/[0.06] hover:border-white/20 rounded-2xl text-left transition-all duration-200 space-y-6"
              >
                <div className="space-y-1">
                  <p className="font-mono text-[10px] text-[#f2f0eb]/25 tracking-widest uppercase">Personal</p>
                  <p className="text-[14px] text-[#f2f0eb]/70 leading-relaxed">
                    Personal identity — socials, messaging, payment handles.
                  </p>
                </div>
                <p className="font-mono text-[11px] text-[#f2f0eb]/30 group-hover:text-[#f2f0eb]/60 transition-colors">
                  Select →
                </p>
              </button>
            </div>

            <p className="text-[12px] text-[#f2f0eb]/20 text-center">
              Already activated?{' '}
              <Link href="/portal" className="text-[#f2f0eb]/40 hover:text-[#f2f0eb]/70 border-b border-white/10 pb-px transition-colors">
                Log in to your portal.
              </Link>
            </p>

          </div>
        </div>
      </main>
    );
  }

  // ── Step 2: Activation form ──────────────────────────────────────────────────

  // Success screen — shown after activation + magic link sent
  if (message?.type === 'success') {
    return (
      <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] font-sans flex flex-col items-center justify-center px-6">
        <div className="w-full max-w-sm space-y-8 text-center">
          <div className="w-10 h-10 rounded-full border border-white/10 bg-[#141414] flex items-center justify-center mx-auto">
            <div className="w-2 h-2 rounded-full bg-[#f2f0eb]/60" />
          </div>
          <div className="space-y-3">
            <p className="font-mono text-[10px] text-[#f2f0eb]/25 tracking-widest uppercase">Activation pending</p>
            <h1 className="font-serif text-2xl text-[#f2f0eb]">
              {loginLinkSent ? 'Check your email.' : 'Activation pending.'}
            </h1>
            <p className="text-[14px] text-[#f2f0eb]/60 leading-relaxed max-w-xs mx-auto">
              We sent a verification link to <span className="text-white font-medium">{email.trim().toLowerCase()}</span>.
            </p>
            <p className="text-[12px] text-[#f2f0eb]/35 leading-relaxed max-w-xs mx-auto">
              Open that email and click the link to activate your card and enter your dashboard. Check your Spam or All Mail folder if you don&rsquo;t see it within a minute.
            </p>
          </div>
          {resendStatus && (
            <p className={`text-[12px] ${resendStatus.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`} role="status">
              {resendStatus.text}
            </p>
          )}
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="w-full py-3 rounded-xl bg-white/10 text-white text-[13px] font-medium hover:bg-white/15 transition-colors disabled:opacity-40"
            >
              {resending ? 'Sending fresh link…' : 'Resend verification email'}
            </button>
            <button
              type="button"
              onClick={() => { setMessage(null); setResendStatus(null); }}
              className="text-[12px] text-[#f2f0eb]/40 hover:text-[#f2f0eb]/80 transition-colors"
            >
              Wrong email? Edit details
            </button>
          </div>
          <p className="text-[12px] text-[#f2f0eb]/25">
            Already verified?{' '}
            <Link href="/portal" className="text-[#f2f0eb]/50 hover:text-[#f2f0eb] border-b border-white/20 pb-px transition-colors">
              Go to portal
            </Link>
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] font-sans flex flex-col">

      <header className="px-6 pt-6">
        <button
          type="button"
          onClick={() => {
            setStep(1);
            setProfileType(null);
            const params = new URLSearchParams(searchParams.toString());
            params.delete('type');
            const qs = params.toString();
            router.replace(qs ? `/activate?${qs}` : '/activate');
          }}
          className="inline-flex items-center gap-1.5 text-[#f2f0eb]/50 hover:text-[#f2f0eb]/85 transition-colors py-1"
        >
          <span className="text-[12px] font-mono tracking-wider">← Back</span>
        </button>
      </header>

      <div className="flex-1 flex flex-col items-center justify-center px-6 py-8">
        <div className="w-full max-w-sm space-y-6">

          {/* Header */}
          <div className="space-y-1.5">
            <p className="font-mono text-[10px] text-[#f2f0eb]/45 tracking-widest uppercase">
              {profileType} · Step 2 of 2
            </p>
            <h1 className="font-serif text-3xl text-[#f2f0eb]">Set up your profile.</h1>
            <p className="text-[14px] text-[#f2f0eb]/55 leading-relaxed">
              This becomes your live profile when someone taps your card.
            </p>
          </div>

          {/* Error message */}
          {message?.type === 'error' && (
            <div className="px-4 py-3 rounded-xl bg-red-950/30 border border-red-900/50 text-red-400 text-[13px]" role="alert">
              {message.text}
            </div>
          )}

          <form onSubmit={handleActivate} autoComplete="off" className="space-y-4">

            {/* Card code — locked if from URL, editable if typed manually */}
            <div className="space-y-1.5">
              <label htmlFor="card-code" className="block font-mono text-[10px] text-[#f2f0eb]/45 tracking-widest uppercase">
                Card code
              </label>
              {codeFromUrl ? (
                // Pre-filled from URL: show as read-only so user can't accidentally change it
                <div className="w-full bg-[#141414] border border-white/[0.08] rounded-xl px-4 py-3 text-[13px] text-[#f2f0eb]/70 font-mono flex items-center justify-between gap-2">
                  <span className="truncate">{cardCode}</span>
                  <span className="shrink-0 font-mono text-[10px] text-[#f2f0eb]/55 tracking-widest">LOCKED</span>
                </div>
              ) : (
                <input
                  id="card-code"
                  type="text"
                  value={cardCode}
                  onChange={e => setCardCode(e.target.value.toUpperCase().trim())}
                  placeholder="PULSE-..."
                  required
                  autoFocus
                  className="w-full bg-[#141414] border border-white/[0.08] rounded-xl px-4 py-3 text-[14px] text-[#f2f0eb] font-mono placeholder:text-white/30 focus:outline-none focus:border-white/25"
                />
              )}
            </div>

            {/* Activation secret */}
            <div className="space-y-1.5">
              <label htmlFor="activation-secret" className="block font-mono text-[10px] text-[#f2f0eb]/45 tracking-widest uppercase">
                Activation secret
              </label>
              <input
                id="activation-secret"
                type="password"
                value={activationSecret}
                onChange={e => setActivationSecret(e.target.value)}
                placeholder="Packaging activation secret"
                required
                autoFocus={Boolean(codeFromUrl)}
                autoComplete="off"
                spellCheck={false}
                className="w-full bg-[#141414] border border-white/[0.08] rounded-xl px-4 py-3 text-[14px] text-[#f2f0eb] font-mono placeholder:text-white/30 focus:outline-none focus:border-white/25"
              />
              <p className="text-[11px] text-[#f2f0eb]/45">
                Found on the insert inside your card packaging. Keep this code private.
              </p>
            </div>

            {/* Full name */}
            <div className="space-y-1.5">
              <label htmlFor="full-name" className="block font-mono text-[10px] text-[#f2f0eb]/45 tracking-widest uppercase">
                Full name
              </label>
              <input
                id="full-name"
                type="text"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder="Isaac Salasiban"
                required
                className="w-full bg-[#141414] border border-white/[0.08] rounded-xl px-4 py-3 text-[14px] text-[#f2f0eb] placeholder:text-white/30 focus:outline-none focus:border-white/25"
              />
            </div>

            {/* Email */}
            <div className="space-y-1.5">
              <label htmlFor="email" className="block font-mono text-[10px] text-[#f2f0eb]/45 tracking-widest uppercase">
                Email address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@domain.com"
                required
                className="w-full bg-[#141414] border border-white/[0.08] rounded-xl px-4 py-3 text-[14px] text-[#f2f0eb] placeholder:text-white/30 focus:outline-none focus:border-white/25"
              />
              <p className="text-[11px] text-[#f2f0eb]/45">
                We&apos;ll send a verification link here to activate your card.
              </p>
            </div>

            {/* Slug */}
            <div className="space-y-1.5">
              <label htmlFor="slug" className="block font-mono text-[10px] text-[#f2f0eb]/45 tracking-widest uppercase">
                Your PULSE link
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] text-[#f2f0eb]/40 pointer-events-none select-none font-mono">
                  /p/
                </span>
                <input
                  id="slug"
                  type="text"
                  value={slug}
                  onChange={e => handleSlugChange(e.target.value)}
                  placeholder={profileType === 'PROFESSIONAL' ? 'isaac' : 'isaac-personal'}
                  required
                  className="w-full bg-[#141414] border border-white/[0.08] rounded-xl pl-10 pr-4 py-3 text-[14px] text-[#f2f0eb] placeholder:text-white/30 focus:outline-none focus:border-white/25"
                />
              </div>
              {slugError ? (
                <p className="text-[11px] text-red-400">{slugError}</p>
              ) : (
                <p className="text-[11px] text-[#f2f0eb]/45">
                  Letters, numbers, and hyphens only. This will be your permanent PULSE link.
                </p>
              )}
            </div>

            {/* Consent */}
            <label htmlFor="consent" className="flex items-start gap-3 cursor-pointer">
              <input
                id="consent"
                type="checkbox"
                checked={consent}
                onChange={e => setConsent(e.target.checked)}
                required
                className="mt-0.5 w-4 h-4 shrink-0 accent-white cursor-pointer"
              />
              <span className="text-[12px] text-[#f2f0eb]/35 leading-relaxed">
                I agree to PULSE&rsquo;s{' '}
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-[#f2f0eb]/55 hover:text-[#f2f0eb] border-b border-white/15 pb-px transition-colors">
                  Terms
                </a>{' '}
                and{' '}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-[#f2f0eb]/55 hover:text-[#f2f0eb] border-b border-white/15 pb-px transition-colors">
                  Privacy Policy
                </a>
                , including tap location logging.
              </span>
            </label>

            <button
              type="submit"
              disabled={loading || !consent || !!slugError}
              aria-busy={loading}
              className="w-full py-3.5 rounded-xl bg-[#f2f0eb] text-black text-[13px] font-semibold hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? 'Activating…' : 'Activate card'}
            </button>

          </form>
        </div>
      </div>
    </main>
  );
}

export default function ActivatePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <p className="font-mono text-[11px] text-[#f2f0eb]/20 tracking-widest">PULSE</p>
      </div>
    }>
      <ActivateContent />
    </Suspense>
  );
}
