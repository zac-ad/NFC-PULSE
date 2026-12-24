'use client';
import { useEffect, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabaseBrowser';
import Link from 'next/link';

export default function ProfessionalLoginPage() {
  const supabase = createSupabaseBrowserClient();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'PULSE | Professional Portal';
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
        ? 'No account found for this email yet. Create a professional profile below first.'
        : err.message;
      setError(msg);
    } else { setSent(true); }
    setLoading(false);
  };

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] flex flex-col items-center justify-center p-6 font-sans">
      <div className="w-full max-w-sm space-y-8">
        <div>
          <Link href="/portal" className="text-[12px] text-white/45 hover:text-white transition-colors">
            ← Back
          </Link>
          <h1 className="font-serif text-3xl text-white mt-6">Professional portal.</h1>
          <p className="text-[14px] text-white/55 mt-2">We&rsquo;ll send a sign-in link to your email.</p>
        </div>

        {sent ? (
          <div className="p-5 rounded-2xl border border-white/10 bg-[#141414] space-y-2" role="status">
            <p className="font-serif text-base text-white">Link sent.</p>
            <p className="text-[13px] text-white/55 leading-relaxed">
              Check <span className="text-white font-medium">{email}</span> and click the link to sign in.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="professional-login-email" className="block font-mono text-[10px] text-white/45 uppercase tracking-widest">
                Email address
              </label>
              <input
                id="professional-login-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
                className="w-full bg-[#141414] border border-white/[0.08] text-white rounded-xl px-4 py-3.5 text-[14px] placeholder:text-white/30 focus:outline-none focus:border-white/25"
              />
            </div>
            {error && <p className="text-[12px] text-red-400" role="alert">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-white text-black text-[13px] font-semibold hover:bg-[#f2f0eb] transition-colors disabled:opacity-40"
            >
              {loading ? 'Sending…' : 'Send magic link'}
            </button>
          </form>
        )}

        <p className="text-[12px] text-white/45 text-center">
          New here?{' '}
          <Link href="/signup?preset=PROFESSIONAL" className="text-white/75 hover:text-white transition-colors border-b border-white/25 pb-px">
            Create a professional profile.
          </Link>
        </p>
      </div>
    </main>
  );
}
