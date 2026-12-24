'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';

// ── Scroll fade hook ──────────────────────────────────────────
function useFadeIn(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) el.classList.add('visible'); },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
}

// ── Card object — the recurring hero ─────────────────────────
function PulseCard({
  mode = 'pro',
  color = 'black',
  size = 'md',
  className = '',
}: {
  mode?: 'pro' | 'personal';
  color?: 'black' | 'white';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const dims = { sm: 'w-36', md: 'w-64', lg: 'w-[400px] max-w-[85vw]' };
  const isPro = mode === 'pro';
  const isBlack = color === 'black';
  return (
    <div
      className={`${dims[size]} aspect-[1.586/1] rounded-[22px] relative overflow-hidden transition-all duration-500 ${
        isBlack
          ? 'border border-white/[0.11] shadow-[0_34px_80px_-34px_rgba(0,0,0,0.95)]'
          : 'border border-black/[0.12] shadow-[0_34px_80px_-34px_rgba(0,0,0,0.5)]'
      } ${className}`}
    >
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-[22px]" style={{
        background: isBlack
          ? "radial-gradient(circle at 18% 12%, rgba(255,255,255,0.075), transparent 28%), linear-gradient(135deg, #191919 0%, #101010 48%, #080808 100%)"
          : "radial-gradient(circle at 18% 12%, rgba(255,255,255,0.95), transparent 30%), linear-gradient(135deg, #ffffff 0%, #f1f0ed 52%, #deddd9 100%)"
      }} />
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-[22px]" style={{
        background: isBlack
          ? "linear-gradient(115deg, rgba(255,255,255,0.035), transparent 34%, rgba(0,0,0,0.18) 100%)"
          : "linear-gradient(115deg, rgba(255,255,255,0.35), transparent 34%, rgba(0,0,0,0.035) 100%)"
      }} />
      <div className="absolute inset-0 p-5 flex flex-col justify-between rounded-[22px]">
        <div className="flex items-center justify-between">
          <span className={`font-serif text-xs ${isBlack ? 'text-white/50' : 'text-black/40'}`}>
            Pulse
          </span>
          <svg className={`w-3.5 h-3.5 ${isBlack ? 'text-white/30' : 'text-black/25'}`}
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M2 12h4l2-6 4 12 3-8 2 2h5" />
          </svg>
        </div>
        <div>
          <p className={`text-[9px] font-mono mb-1 ${isBlack ? 'text-white/30' : 'text-black/30'}`}>
            {isPro ? 'professional' : 'personal'}
          </p>
          <p className={`font-serif text-sm leading-tight ${isBlack ? 'text-white' : 'text-black'}`}>
            {isPro ? 'Isaac Salasiban' : 'Isaac'}
          </p>
          {isPro && <p className={`text-[11px] mt-0.5 ${isBlack ? 'text-white/40' : 'text-black/40'}`}>Founder</p>}
        </div>
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────
export default function LandingPage() {
  const [tapState, setTapState] = useState<'idle' | 'approaching' | 'connected'>('idle');
  const [identity, setIdentity] = useState<'pro' | 'personal'>('pro');
  const [cardColor, setCardColor] = useState<'black' | 'white'>('black');
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const s2  = useRef<HTMLElement>(null);
  const s3  = useRef<HTMLElement>(null);
  const s4  = useRef<HTMLElement>(null);
  const s5  = useRef<HTMLElement>(null);
  const s6  = useRef<HTMLElement>(null);
  const s7  = useRef<HTMLElement>(null);
  const s8  = useRef<HTMLElement>(null);
  const s9  = useRef<HTMLElement>(null);
  const s10 = useRef<HTMLElement>(null);
  useFadeIn(s2); useFadeIn(s3); useFadeIn(s4);
  useFadeIn(s5); useFadeIn(s6); useFadeIn(s7);
  useFadeIn(s8); useFadeIn(s9); useFadeIn(s10);

  const handleTap = useCallback(() => {
    if (tapState !== 'idle') {
      setTapState('idle');
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      return;
    }
    setTapState('approaching');
    tapTimerRef.current = setTimeout(() => {
      setTapState('connected');
    }, 700);
  }, [tapState]);

  useEffect(() => () => { if (tapTimerRef.current) clearTimeout(tapTimerRef.current); }, []);

  const profileLinks = {
    pro: ['Corporate vCard', 'LinkedIn', 'Calendar'],
    personal: ['Instagram', 'WhatsApp', 'Venmo'],
  };

  return (
    <>
      {/* ── Nav ──────────────────────────────────────────────── */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-[#0a0a0a]/85 backdrop-blur-md border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4">
          <Link href="/" className="shrink-0 flex items-center gap-2 font-serif text-base text-white/85 hover:text-white transition-colors">
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M2 12h4l2-6 4 12 3-8 2 2h5" />
            </svg>
            PULSE
          </Link>
          <div className="flex items-center gap-4 sm:gap-6">
            <Link href="/features" className="whitespace-nowrap text-[13px] text-white/55 hover:text-white transition-colors py-1">
              Features
            </Link>
            <Link href="/updates" className="whitespace-nowrap text-[13px] text-white/55 hover:text-white transition-colors py-1">
              Updates
            </Link>
            <Link href="/portal" className="whitespace-nowrap text-[13px] text-white/55 hover:text-white transition-colors py-1">
              Log in
            </Link>
            <Link href="/onboarding" className="hidden sm:inline whitespace-nowrap text-[13px] text-white/85 hover:text-white transition-colors border-b border-white/25 hover:border-white/60 pb-px">
              Get your card
            </Link>
          </div>
        </div>
      </nav>

      <main className="bg-[#0a0a0a] text-[#f2f0eb] overflow-x-hidden">

        {/* ── 01 · HERO ─────────────────────────────────────── */}
        <section className="min-h-screen flex flex-col items-center justify-center text-center px-6 pt-20 pb-16 relative">
          {/* single, quiet radial — appears only here */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[60%] w-[800px] h-[800px] rounded-full"
              style={{ background: 'radial-gradient(circle, rgba(124,110,248,0.06) 0%, transparent 65%)' }} />
          </div>

          <h1 className="font-serif text-[clamp(52px,9vw,108px)] leading-[1.0] text-white relative z-10">
            <span className="word-mask"><span className="word-reveal" style={{ animationDelay: '0s' }}>Make</span></span>{' '}
            <span className="word-mask"><span className="word-reveal" style={{ animationDelay: '0.07s' }}>an</span></span>
            <br />
            <span className="word-mask"><span className="word-reveal" style={{ animationDelay: '0.14s' }}>impression.</span></span>
          </h1>

          <p className="mt-8 font-serif text-[clamp(20px,3vw,28px)] text-white/40 relative z-10">
            With one tap.
          </p>

          <a href="#ch2" className="mt-20 flex flex-col items-center gap-3 text-white/25 hover:text-white/50 transition-colors relative z-10">
            <span className="text-[11px] font-mono tracking-[0.2em]">scroll</span>
            <span className="block w-px h-12 bg-current" />
          </a>
        </section>

        {/* ── 02 · BRAND STATEMENT ──────────────────────────── */}
        <section id="ch2" ref={s2} className="fade-section px-6 py-32 border-t border-white/[0.05]">
          <div className="max-w-5xl mx-auto">
            <p className="font-serif text-[clamp(32px,5vw,64px)] leading-[1.08] text-white max-w-2xl">
              Business cards were made for paper.
            </p>
            <div className="mt-6 h-px w-16 bg-[#7c6ef8]" />
          </div>
        </section>

        {/* ── 03 · PULSE WAS MADE FOR PEOPLE ───────────────── */}
        <section ref={s3} className="fade-section px-6 py-32 border-t border-white/[0.05]">
          <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:items-end justify-between gap-12">
            <p className="font-serif text-[clamp(32px,5vw,64px)] leading-[1.08] text-white max-w-xl">
              PULSE was made<br />for people.
            </p>
            <p className="text-[16px] text-white/40 max-w-xs leading-relaxed md:pb-2">
              The physical card never changes. The identity it carries can evolve every day — update once, and everyone who taps your card sees the new you.
            </p>
          </div>
        </section>

        {/* ── 04 · TAP DEMONSTRATION ────────────────────────── */}
        <section ref={s4} className="fade-section px-6 py-32 border-t border-white/[0.05]">
          <div className="max-w-5xl mx-auto">
            <p className="font-mono text-[11px] text-white/30 tracking-[0.2em] mb-16 text-center">tap → share → connect</p>

            {/* The relationship: card ← signal → phone */}
            <div className="flex flex-col md:flex-row items-center justify-center gap-6 md:gap-8">

              {/* Card side */}
              <div className="flex flex-col items-center gap-4">
                <button
                  type="button"
                  onClick={handleTap}
                  aria-pressed={tapState !== 'idle'}
                  aria-label={tapState === 'connected' ? 'Reset PULSE card tap demonstration' : 'Tap the PULSE card to preview connection'}
                  className={`text-left cursor-pointer transition-all duration-700 select-none rounded-[22px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7c6ef8] ${
                    tapState === 'approaching' ? 'translate-y-3 md:translate-y-0 md:translate-x-10' :
                    tapState === 'connected'   ? 'translate-y-1.5 md:translate-y-0 md:translate-x-6' : ''
                  }`}
                >
                  <PulseCard mode={identity} color={cardColor} size="md" />
                </button>
                <p className="text-[11px] font-mono text-white/45">
                  {tapState === 'idle' ? 'tap the card' : tapState === 'approaching' ? 'approaching...' : 'connected'}
                </p>
              </div>

              {/* Signal channel */}
              <div className="h-10 w-16 md:h-16 md:w-auto md:flex-1 md:max-w-[120px] flex items-center justify-center relative md:mx-2">
                {tapState !== 'idle' && (
                  <div className="absolute inset-0 flex flex-col md:flex-row items-center gap-1.5 justify-center">
                    {[0, 1, 2].map(i => (
                      <span
                        key={i}
                        className="w-1 h-1 rounded-full bg-[#7c6ef8]"
                        style={{
                          opacity: tapState === 'connected' ? 0.9 : 0.4,
                          animation: tapState === 'approaching'
                            ? `pulse-dot 0.8s ease-in-out ${i * 0.15}s infinite`
                            : 'none',
                        }}
                      />
                    ))}
                  </div>
                )}
                {tapState === 'idle' && (
                  <>
                    <div className="h-full w-px bg-white/[0.10] md:hidden" />
                    <div className="hidden md:block w-full h-px bg-white/[0.10]" />
                  </>
                )}
              </div>

              {/* Phone side */}
              <div className="flex flex-col items-center gap-4">
                <div
                  className={`w-44 md:w-40 rounded-2xl border transition-all duration-500 overflow-hidden ${
                    tapState === 'connected'
                      ? 'border-[#7c6ef8]/40 bg-[#141414]'
                      : 'border-white/[0.08] bg-[#0e0e0e]'
                  }`}
                >
                  <div className="p-4 min-h-[102px] flex flex-col justify-between">
                    {tapState === 'connected' ? (
                      <>
                        <div className="flex items-center gap-1.5 mb-3">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#7c6ef8]" />
                          <span className="text-[9px] font-mono text-[#7c6ef8] tracking-wider">profile open</span>
                        </div>
                        <div>
                          <p className="font-serif text-sm text-white">
                            {identity === 'pro' ? 'Isaac Salasiban' : 'Isaac'}
                          </p>
                          <p className="text-[11px] text-white/50 mt-0.5">
                            {identity === 'pro' ? 'Founder' : 'Personal'}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {profileLinks[identity].map(l => (
                              <span key={l} className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-white/55">{l}</span>
                            ))}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="h-full flex items-center justify-center">
                        <span className="text-[10px] font-mono text-white/45">waiting</span>
                      </div>
                    )}
                  </div>
                </div>
                <p className="text-[11px] font-mono text-white/45">phone</p>
              </div>
            </div>

            <p className="text-center mt-16 font-serif text-[clamp(18px,2.5vw,26px)] text-white/60">
              One tap. Everything worth sharing.
            </p>
          </div>
        </section>

        {/* ── 05 · ONE PULSE, TWO EXPERIENCES ──────────────── */}
        <section id="portals" ref={s5} className="fade-section px-6 py-32 border-t border-white/[0.05]">
          <div className="max-w-5xl mx-auto">
            <div className="text-center mb-16">
              <h2 className="font-serif text-[clamp(28px,4vw,52px)] leading-[1.08] text-white">
                One PULSE.<br />Two experiences.
              </h2>
              <p className="mt-4 text-[15px] text-white/40">Choose the identity you share. Choose the finish you carry.</p>
            </div>

            {/* Identity toggle */}
            <div className="flex flex-col items-center gap-10">
              <div className="inline-flex rounded-full bg-white/[0.04] border border-white/[0.08] p-1">
                {(['pro', 'personal'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setIdentity(mode)}
                    className={`px-6 py-2.5 rounded-full text-[13px] font-medium transition-all duration-300 ${
                      identity === mode
                        ? 'bg-white text-black'
                        : 'text-white/40 hover:text-white/70'
                    }`}
                  >
                    {mode === 'pro' ? 'Professional' : 'Personal'}
                  </button>
                ))}
              </div>

              {/* Single transforming identity */}
              <div className="w-full max-w-sm">
                <div className={`rounded-3xl p-8 border transition-all duration-500 ${
                  identity === 'pro'
                    ? 'bg-[#141414] border-white/10'
                    : 'bg-[#f2f0eb] border-black/10'
                }`}>
                  <div className="flex items-start justify-between mb-6">
                    <div>
                      <p className={`text-[10px] font-mono mb-2 ${identity === 'pro' ? 'text-white/30' : 'text-black/30'}`}>
                        {identity === 'pro' ? 'professional identity' : 'personal identity'}
                      </p>
                      <p className={`font-serif text-2xl ${identity === 'pro' ? 'text-white' : 'text-black'}`}>
                        {identity === 'pro' ? 'Isaac Salasiban' : 'Isaac'}
                      </p>
                      {identity === 'pro' && (
                        <p className="text-[13px] text-white/40 mt-1">Founder</p>
                      )}
                    </div>
                    <PulseCard mode={identity} color={cardColor} size="sm" />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {profileLinks[identity].map(link => (
                      <span
                        key={link}
                        className={`text-[12px] px-3 py-1.5 rounded-full ${
                          identity === 'pro'
                            ? 'bg-white/5 text-white/50'
                            : 'bg-black/5 text-black/50'
                        }`}
                      >
                        {link}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Portal links — understated */}
              <div className="flex items-center gap-6 text-[13px]">
                <Link href={`/portal/${identity === 'pro' ? 'professional' : 'personal'}/login`}
                  className="text-white/30 hover:text-white/60 transition-colors">
                  Log in
                </Link>
                <span className="text-white/10">·</span>
                <Link href={`/signup?preset=${identity === 'pro' ? 'PROFESSIONAL' : 'PERSONAL'}`}
                  className="text-white/60 hover:text-white transition-colors border-b border-white/20 hover:border-white/50 pb-px">
                  Create {identity === 'pro' ? 'professional' : 'personal'} profile
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* ── 06 · CARD STAYS / PROFILE CHANGES ────────────── */}
        <section ref={s6} className="fade-section px-6 py-32 border-t border-white/[0.05]">
          <div className="max-w-5xl mx-auto grid md:grid-cols-2 gap-16 items-center">
            <div>
              <h2 className="font-serif text-[clamp(28px,4vw,52px)] leading-[1.08] text-white">
                Your card stays.<br />
                <span className="text-white/40">Your profile changes.</span>
              </h2>
              <p className="mt-6 text-[16px] text-white/40 leading-relaxed max-w-sm">
                Update your role at 9am. Everyone who taps at 10am sees the new version. No reprint. No delay.
              </p>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl border border-white/[0.06] bg-[#111] p-5 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-mono text-white/25 mb-1">physical card · unchanged</p>
                  <p className="font-mono text-sm text-white tracking-widest">CARD-9002</p>
                </div>
                <span className="text-[11px] font-mono text-white/20">permanent</span>
              </div>

              <div className="flex items-center gap-3 py-2 px-5">
                <div className="h-px flex-1 bg-[#7c6ef8]/20" />
                <span className="text-[10px] font-mono text-[#7c6ef8]/60">profile syncs</span>
                <div className="h-px flex-1 bg-[#7c6ef8]/20" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { t: 'yesterday', name: 'Junior Developer', co: 'First Company' },
                  { t: 'today',     name: 'Lead Engineer',    co: 'New Company' },
                ].map(({ t, name, co }) => (
                  <div key={t} className="rounded-xl border border-white/[0.05] bg-[#111] p-4">
                    <p className="text-[10px] font-mono text-white/25 mb-2">{t}</p>
                    <p className="font-serif text-sm text-white">{name}</p>
                    <p className="text-[11px] text-white/35 mt-0.5">{co}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ── 07 · LIVE PROFILE ─────────────────────────────── */}
        <section ref={s7} className="fade-section px-6 py-32 border-t border-white/[0.05]">
          <div className="max-w-5xl mx-auto text-center space-y-12">
            <h2 className="font-serif text-[clamp(28px,4vw,52px)] leading-[1.08] text-white">
              One profile.<br />
              <span className="text-white/40">Everything worth sharing.</span>
            </h2>

            {/* Profile preview — representative, not a full screenshot */}
            <div className="inline-block text-left w-full max-w-xs rounded-3xl border border-white/[0.08] bg-[#111] overflow-hidden">
              <div className="p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-white/10" />
                  <div>
                    <p className="font-serif text-sm text-white">
                      {identity === 'pro' ? 'Isaac Salasiban' : 'Isaac'}
                    </p>
                    <p className="text-[11px] text-white/45">
                      {identity === 'pro' ? 'Founder' : 'Personal'}
                    </p>
                  </div>
                </div>
                <div className="space-y-2 pt-1">
                  {(identity === 'pro'
                    ? ['LinkedIn', 'Corporate vCard', 'Book a meeting', 'Portfolio']
                    : ['Instagram', 'WhatsApp', 'Personal vCard', 'Payment QR']
                  ).map(item => (
                    <div key={item} className="flex items-center justify-between py-2.5 border-b border-white/[0.04]">
                      <span className="text-[13px] text-white/75">{item}</span>
                      <span className="text-[11px] text-white/35">→</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-[14px] font-mono text-white/40 tracking-wider">
              this is what they see when they tap
            </p>
          </div>
        </section>

        {/* ── 08 · THE CARD ─────────────────────────────────── */}
        <section id="card" ref={s8} className="fade-section px-6 py-32 border-t border-white/[0.05]">
          <div className="max-w-5xl mx-auto">
            <div className="text-center mb-16">
              <h2 className="font-serif text-[clamp(32px,5vw,64px)] leading-[1.05] text-white">
                Made to be carried.
              </h2>
              <p className="mt-4 text-[15px] text-white/45">
                Choose the card. PULSE stays the same.
              </p>
            </div>

            {/* One physical card, two finishes — the buyer chooses. */}
            <div className="flex flex-col items-center">
              <div
                className="relative flex justify-center items-center min-h-[300px]"
              >
                <div className="relative transition-transform duration-500 ease-out hover:-translate-y-1">
                  <PulseCard mode={identity} color={cardColor} size="lg" />
                </div>
              </div>

              <div className="mt-8 inline-flex rounded-full bg-white/[0.04] border border-white/[0.08] p-1">
                {(['black', 'white'] as const).map(color => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setCardColor(color)}
                    aria-pressed={cardColor === color}
                    className={`px-7 py-2.5 rounded-full text-[12px] font-medium transition-all duration-500 ${
                      cardColor === color
                        ? color === 'black'
                          ? 'bg-[#181818] text-white border border-white/10'
                          : 'bg-[#f2f0eb] text-black'
                        : 'text-white/45 hover:text-white/80'
                    }`}
                  >
                    {color === 'black' ? 'Black' : 'White'}
                  </button>
                ))}
              </div>

              <p className="mt-4 text-[11px] font-mono tracking-[0.16em] text-white/45 uppercase">
                {cardColor === 'black' ? 'Matte black' : 'Clean white'} · your choice
              </p>
            </div>

            <div className="max-w-sm mx-auto mt-20 space-y-3">
              {[
                ['Finish', cardColor === 'black' ? 'Matte black' : 'Clean white'],
                ['Identity', identity === 'pro' ? 'Professional' : 'Personal'],
                ['NFC', 'Batteryless · one tap'],
                ['Fallback', 'Laser-etched QR on reverse'],
              ].map(([dt, dd]) => (
                <div key={dt} className="flex justify-between text-[13px] border-b border-white/[0.04] pb-3">
                  <span className="text-white/45 font-mono text-[11px]">{dt}</span>
                  <span className="text-white/70">{dd}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── 09 · EMOTION ─────────────────────────────────── */}
        <section ref={s9} className="fade-section px-6 py-40 border-t border-white/[0.05]">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="font-serif text-[clamp(36px,6vw,72px)] leading-[1.05] text-white">
              Don&rsquo;t hand over a card.
              <br />
              <span className="text-white/45">Leave an impression.</span>
            </h2>
            <p className="mt-8 text-[17px] text-white/45 leading-relaxed max-w-sm mx-auto">
              The people worth knowing remember the ones who made something effortless.
            </p>
          </div>
        </section>

        {/* ── 10 · PRIVACY / TRUST ───────────────────────────── */}
        <section ref={s10} className="fade-section px-6 py-32 border-t border-white/[0.05]">
          <div className="max-w-5xl mx-auto grid md:grid-cols-[0.85fr_1.15fr] gap-16 items-start">
            <div>
              <p className="text-[11px] font-mono tracking-[0.2em] text-white/45 mb-5">A QUIET PROMISE</p>
              <h2 className="font-serif text-[clamp(32px,5vw,58px)] leading-[1.05] text-white">
                Share what matters.
                <br />
                <span className="text-white/45">Keep what is personal.</span>
              </h2>
            </div>
            <div className="space-y-6 text-[15px] leading-relaxed text-white/50">
              <p>
                PULSE is built around choice. Your public profile can stay simple, while selected contact and payment details can be available only after a PULSE connection.
              </p>
              <p>
                We show people what you choose to share. We do not need to expose how the system works to make the experience work for you.
              </p>
              <div className="pt-5 border-t border-white/[0.06]">
                <p className="text-white/70 text-[14px]">Your card is the introduction. Your profile is yours to control.</p>
                <Link href="/privacy" className="inline-block mt-4 text-[13px] text-white/55 hover:text-white border-b border-white/20 hover:border-white/50 pb-1 transition-colors">
                  Read our privacy policy →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* ── 11 · CTA ─────────────────────────────────────── */}
        <section className="px-6 py-32 border-t border-white/[0.05]">
          <div className="max-w-5xl mx-auto flex flex-col md:flex-row items-center justify-between gap-12">
            <div>
              <h2 className="font-serif text-[clamp(28px,4vw,52px)] leading-[1.08] text-white">
                Share your PULSE.
              </h2>
              <p className="mt-3 text-[15px] text-white/45">A living identity you carry in your wallet.</p>
            </div>

            <div className="flex flex-col items-center gap-4 flex-none">
              {/* Violet appears here — the only prominent use */}
              <Link
                href="/onboarding"
                className="px-10 py-4 rounded-full text-[15px] font-medium text-white transition-all"
                style={{ background: '#7c6ef8', boxShadow: '0 0 48px rgba(124,110,248,0.25)' }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.boxShadow = '0 0 72px rgba(124,110,248,0.45)'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.boxShadow = '0 0 48px rgba(124,110,248,0.25)'; }}
              >
                Get your PULSE
              </Link>
              <Link href="/portal" className="text-[13px] text-white/45 hover:text-white/80 py-1 transition-colors">
                Already have a card? Log in
              </Link>
            </div>
          </div>
        </section>

        {/* ── Footer ───────────────────────────────────────── */}
        <footer className="border-t border-white/[0.05] px-6 py-10">
          <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-[11px] text-white/40 font-mono">
            <span>PULSE · {new Date().getFullYear()}</span>
            <div className="flex gap-x-5 gap-y-1 flex-wrap justify-center">
              <Link href="/portal/professional/login" className="py-1.5 hover:text-white/80 transition-colors">Professional</Link>
              <Link href="/portal/personal/login"     className="py-1.5 hover:text-white/80 transition-colors">Personal</Link>
              <Link href="/enterprise/login"          className="py-1.5 hover:text-white/80 transition-colors">Enterprise</Link>
              <Link href="/support"                   className="py-1.5 hover:text-white/80 transition-colors">Support</Link>
              <Link href="/updates"                   className="py-1.5 hover:text-white/80 transition-colors">Updates</Link>
              <Link href="/privacy"                   className="py-1.5 hover:text-white/80 transition-colors">Privacy</Link>
              <Link href="/terms"                     className="py-1.5 hover:text-white/80 transition-colors">Terms</Link>
              <Link href="/cookies"                   className="py-1.5 hover:text-white/80 transition-colors">Cookies</Link>
              <Link href="/refund"                    className="py-1.5 hover:text-white/80 transition-colors">Refunds</Link>
            </div>
            <span>Business cards were made for paper.</span>
          </div>
        </footer>

      </main>

      <style>{`
        @keyframes pulse-dot {
          0%, 100% { opacity: 0.2; transform: scale(0.8); }
          50%       { opacity: 1;   transform: scale(1.2); }
        }
      `}</style>
    </>
  );
}
