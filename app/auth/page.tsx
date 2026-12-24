'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabaseBrowser';
import Link from 'next/link';

function AuthForm() {
  const supabase = createSupabaseBrowserClient();
  const searchParams = useSearchParams();
  const preset = searchParams.get('preset')?.toUpperCase() === 'PERSONAL' ? 'PERSONAL' : 'PROFESSIONAL';

  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    document.title = 'PULSE | Sign Up or Sign In';
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !consent) return;

    setLoading(true);
    setMessage(null);

    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        emailRedirectTo: typeof window !== 'undefined'
          ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(`/dashboard?preset=${preset}`)}`
          : undefined,
      },
    });

    if (error) {
      setMessage({ type: 'error', text: error.message });
    } else {
      setMessage({
        type: 'success',
        text: `Sign-in link sent to ${email.trim().toLowerCase()}. Check your inbox to continue setting up your ${preset.toLowerCase()} identity.`,
      });
    }
    setLoading(false);
  };

  return (
    <div className="w-full max-w-sm space-y-8">
      <div>
        <Link href="/onboarding" className="text-[12px] text-white/45 hover:text-white transition-colors">
          ← Back
        </Link>
        <p className="font-mono text-[10px] text-white/40 uppercase tracking-widest mt-6 mb-2">
          {preset} · Step 2 of 2
        </p>
        <h1 className="font-serif text-3xl text-white">Continue with email.</h1>
        <p className="text-[14px] text-white/50 mt-2 leading-relaxed">
          We&rsquo;ll send a secure passwordless link to set up or sign in to your {preset.toLowerCase()} PULSE identity.
        </p>
      </div>

      {message && (
        <div
          role={message.type === 'error' ? 'alert' : 'status'}
          className={`p-4 rounded-xl border text-[13px] leading-relaxed ${
            message.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
              : 'bg-red-950/40 border-red-900/60 text-red-400'
          }`}
        >
          {message.text}
        </div>
      )}

      <form onSubmit={handleAuth} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="auth-email" className="block font-mono text-[10px] text-white/45 uppercase tracking-widest">
            Email address
          </label>
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@domain.com"
            required
            className="w-full bg-[#141414] border border-white/[0.08] rounded-xl px-4 py-3.5 text-[14px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/25"
          />
        </div>

        <label className="flex items-start gap-3 cursor-pointer select-none py-1">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            required
            className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#141414] accent-white shrink-0"
          />
          <span className="text-[12px] text-white/50 leading-relaxed">
            I agree to the{' '}
            <Link href="/terms" className="text-white/80 underline underline-offset-4 hover:text-white">Terms</Link>{' '}
            and{' '}
            <Link href="/privacy" className="text-white/80 underline underline-offset-4 hover:text-white">Privacy Policy</Link>.
          </span>
        </label>

        <button
          type="submit"
          disabled={loading || !consent}
          className="w-full py-3.5 bg-white text-black font-semibold text-[13px] rounded-xl hover:bg-[#f2f0eb] transition-colors disabled:opacity-40"
        >
          {loading ? 'Sending link…' : 'Continue with email'}
        </button>
      </form>

      <p className="text-[12px] text-white/40 text-center">
        Already have an account?{' '}
        <Link href="/portal" className="text-white/75 hover:text-white border-b border-white/25 pb-px transition-colors">
          Sign in
        </Link>
      </p>
    </div>
  );
}

export default function AuthPage() {
  return (
    <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] font-sans flex flex-col items-center justify-center p-6">
      <Suspense fallback={<div className="text-xs text-white/40 font-mono">Loading…</div>}>
        <AuthForm />
      </Suspense>
    </main>
  );
}