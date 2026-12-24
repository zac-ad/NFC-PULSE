import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Cookie Policy' };

export default function CookiePolicyPage() {
  return (
    <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] font-sans">
      <div className="max-w-2xl mx-auto px-6 py-16 space-y-10">
        <div>
          <Link href="/" className="text-[12px] text-white/45 hover:text-white transition-colors">← Home</Link>
          <p className="font-mono text-[10px] text-white/40 tracking-widest mt-6 mb-3">LEGAL</p>
          <h1 className="font-serif text-4xl text-white">Cookie Policy</h1>
          <p className="text-[12px] text-white/40 font-mono mt-3">Effective September 14, 2026</p>
        </div>

        {[
          {
            title: 'What cookies we use',
            body: `PULSE uses strictly necessary cookies to keep sessions secure and deliver tap-unlocked profile details:

1. Account sign-in cookies
   Purpose: Keeps you signed in to your PULSE dashboard and protects account actions.
   Duration: Session / up to 7 days.
   Required: Yes — authenticated features cannot function without them.

2. Temporary card-connection cookies
   Purpose: Remembers an active physical card tap so private contact details and payment QR codes stay unlocked during your visit.
   Duration: Up to 30 minutes of inactivity.
   Required: Yes — only set after tapping an active PULSE card.

3. Organization & administrative portal cookies
   Purpose: Keeps authorized organization and internal operators signed in to their management dashboards.
   Duration: 8 hours (admin) or up to 7 days (organization).
   Required: Yes — only set when signing in to a management portal.

We do NOT use:
• Advertising or tracking cookies
• Third-party analytics cookies (Google Analytics, Meta Pixel, etc.)
• Cross-site social media tracking cookies`,
          },
          {
            title: 'Cookie consent',
            body: `Because we only use strictly necessary cookies required for the service to function securely, no advertising or tracking cookie banner is displayed.`,
          },
          {
            title: 'Managing cookies',
            body: `You can clear or block cookies at any time through your browser settings. Deleting sign-in cookies will sign you out of your PULSE account, and blocking essential cookies may prevent tap-unlocked details and dashboard features from working properly.`,
          },
        ].map(({ title, body }) => (
          <section key={title} className="space-y-3 border-t border-white/[0.06] pt-8">
            <h2 className="font-serif text-lg text-white">{title}</h2>
            <p className="text-[14px] text-white/55 leading-relaxed whitespace-pre-line">{body}</p>
          </section>
        ))}

        <section className="space-y-3 border-t border-white/[0.06] pt-8">
          <h2 className="font-serif text-lg text-white">Contact</h2>
          <p className="text-[14px] text-white/55 leading-relaxed">
            Cookie-related questions:{' '}
            <a
              href="mailto:pulse.companynfc@gmail.com"
              className="text-white/80 hover:text-white border-b border-white/20 hover:border-white/50 pb-px transition-colors"
            >
              pulse.companynfc@gmail.com
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}
