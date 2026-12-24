import type { Metadata } from 'next';
import { supabaseAdmin } from '@/lib/supabaseAdmin';

type LayoutProps = {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!slug || slug.length > 120) {
    return { title: 'Profile' };
  }

  try {
    // Strictly public fields only — never query or expose phone, email, or private links in metadata.
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('full_name, title, company, bio, is_active')
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle();

    if (!profile) {
      return { title: 'Profile Private' };
    }

    const displayName = profile.full_name || 'PULSE Profile';
    const roleLine = [profile.title, profile.company].filter(Boolean).join(' · ');
    const description =
      (profile.bio && profile.bio.trim().slice(0, 160)) ||
      (roleLine ? `${displayName} — ${roleLine} on PULSE.` : `${displayName}'s PULSE digital card.`);

    return {
      title: displayName,
      description,
      openGraph: {
        title: `${displayName} | PULSE`,
        description,
        type: 'profile',
      },
    };
  } catch {
    return { title: 'Profile' };
  }
}

export default function ProfileSlugLayout({ children }: LayoutProps) {
  return children;
}
