'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabaseBrowser';
import Link from 'next/link';

function LoginForm() {
  const supabase = createSupabaseBrowserClient();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get('email') || '';
  const rawNext = searchParams.get('next') || '/dashboard';
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/dashboard';

  const [email, setEmail] = useState(initialEmail);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    document.title = 'PULSE | Log In';
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;

    setLoading(true);
    setMessage(null);

    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: typeof window !== 'undefined'
          ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`
          : undefined,
      },
    });

    if (error) {
      const msg = error.message.toLowerCase().includes('signups not allowed')
        ? 'No account found for this email yet. Please create a profile first.'
        : error.message;
      setMessage({ type: 'error', text: msg });
    } else {
      setMessage({
        type: 'success',
        text: `Sign-in link sent to ${email.trim().toLowerCase()}. Check your inbox to continue.`,
      });
    }
    setLoading(false);
  };

  return (
    <div className="w-full max-w-sm space-y-8">
      <div>
        <Link href="/portal" className="text-[12px] text-white/45 hover:text-white transition-colors">
          ← Back
        </Link>
        <p className="font-mono text-[10px] text-white/40 tracking-widest uppercase mt-6 mb-2">SIGN IN</p>
        <h1 className="font-serif text-3xl text-white">Welcome back.</h1>
        <p className="text-[14px] text-white/50 mt-2 leading-relaxed">
          Enter your registered email and we&rsquo;ll send a sign-in link.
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

      <form onSubmit={handleLogin} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="login-email" className="block font-mono text-[10px] text-white/45 uppercase tracking-widest">
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@domain.com"
            required
            className="w-full bg-[#141414] border border-white/[0.08] rounded-xl px-4 py-3.5 text-[14px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/25"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 bg-white text-black font-semibold text-[13px] rounded-xl hover:bg-[#f2f0eb] transition-colors disabled:opacity-40"
        >
          {loading ? 'Sending link…' : 'Send sign-in link'}
        </button>
      </form>

      <p className="text-[12px] text-white/40 text-center">
        Don&rsquo;t have a profile yet?{' '}
        <Link href="/onboarding" className="text-white/75 hover:text-white border-b border-white/25 pb-px transition-colors">
          Get started
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] font-sans flex flex-col items-center justify-center p-6">
      <Suspense fallback={<div className="text-xs text-white/40 font-mono">Loading…</div>}>
        <LoginForm />
      </Suspense>
    </main>
  );
}