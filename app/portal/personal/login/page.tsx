'use client';
import { useEffect, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabaseBrowser';
import Link from 'next/link';

export default function PersonalLoginPage() {
  const supabase = createSupabaseBrowserClient();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'PULSE | Personal Portal';
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError('');
    const { error: err } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fdashboard` },
    });
    if (err) {
      const msg = err.message.toLowerCase().includes('signups not allowed')
        ? 'No account found for this email yet. Create a personal profile below first.'
        : err.message;
      setError(msg);
    } else { setSent(true); }
    setLoading(false);
  };

  return (
    <main className="min-h-screen bg-[#f2f0eb] text-[#0a0a0a] flex flex-col items-center justify-center p-6 font-sans">
      <div className="w-full max-w-sm space-y-8">
        <div>
          <Link href="/portal" className="text-[12px] text-black/55 hover:text-black transition-colors">
            ← Back
          </Link>
          <h1 className="font-serif text-3xl text-black mt-6">Personal portal.</h1>
          <p className="text-[14px] text-black/60 mt-2">We&rsquo;ll send a sign-in link to your email.</p>
        </div>

        {sent ? (
          <div className="p-5 rounded-2xl border border-black/10 bg-white space-y-2" role="status">
            <p className="font-serif text-base text-black">Link sent.</p>
            <p className="text-[13px] text-black/60 leading-relaxed">
              Check <span className="text-black font-medium">{email}</span> and click the link to sign in.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="personal-login-email" className="block font-mono text-[10px] text-black/55 uppercase tracking-widest">
                Email address
              </label>
              <input
                id="personal-login-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@email.com"
                required
                className="w-full bg-white border border-black/[0.12] text-black rounded-xl px-4 py-3.5 text-[14px] placeholder:text-black/40 focus:outline-none focus:border-black/35"
              />
            </div>
            {error && <p className="text-[12px] text-red-600" role="alert">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-black text-white text-[13px] font-semibold hover:bg-[#1a1a1a] transition-colors disabled:opacity-40"
            >
              {loading ? 'Sending…' : 'Send magic link'}
            </button>
          </form>
        )}

        <p className="text-[12px] text-black/55 text-center">
          New here?{' '}
          <Link href="/signup?preset=PERSONAL" className="text-black/80 hover:text-black transition-colors border-b border-black/30 pb-px">
            Create a personal profile.
          </Link>
        </p>
      </div>
    </main>
  );
}
