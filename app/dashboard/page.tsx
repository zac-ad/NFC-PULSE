'use client';

import { useEffect, useState, useCallback, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabaseBrowser';
import Link from 'next/link';
import { parseDevice } from '@/lib/parseDevice';

// Module-level singleton — created once, reused across renders, so the
// auth listener set up below doesn't get torn down and recreated on
// every re-render of the dashboard.
const supabaseAuth = createSupabaseBrowserClient();

interface LinkItem {
  id?: string;
  title: string;
  url: string;
  type: 'link' | 'qr';
  visibility?: 'public' | 'tap';
}

interface TapEvent {
  id: string;
  created_at: string;
  city?: string;
  country?: string;
  user_agent?: string;
}

interface ProfileData {
  id: string;
  account_id: string;
  full_name: string;
  title: string;
  company: string;
  bio: string;
  phone: string;
  email: string;
  slug: string;
  avatar_url: string;
  banner_url: string;
  is_active: boolean;
  profile_type: 'PROFESSIONAL' | 'PERSONAL';
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[10px] font-mono text-white/45 tracking-widest uppercase">{label}</label>
      {children}
    </div>
  );
}

const inputCls = "w-full bg-[#1a1a1a] border border-white/[0.08] rounded-xl px-4 py-3 text-[14px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/25";

// ── Helper: get session token for API calls ───────────────────
async function getToken(): Promise<string | null> {
  const { data: { session } } = await supabaseAuth.auth.getSession();
  return session?.access_token || null;
}

async function apiCall(url: string, method: string, body?: object) {
  const token = await getToken();
  if (!token) return { error: 'Not authenticated' };
  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const presetParam = (searchParams.get('preset')?.toUpperCase() as 'PROFESSIONAL' | 'PERSONAL') || 'PROFESSIONAL';
  const justActivated = searchParams.get('activated') === '1';

  const [loading, setLoading]             = useState(true);
  const [switchingProfile, setSwitchingProfile] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [saving, setSaving]               = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingQr, setUploadingQr]         = useState(false);

  const [userAccount, setUserAccount]     = useState<{id: string; email: string} | null>(null);
  const [profiles, setProfiles]           = useState<ProfileData[]>([]);
  const [activeTab, setActiveTab]         = useState<'PROFESSIONAL' | 'PERSONAL'>(presetParam);

  const [currentProfileId, setCurrentProfileId] = useState<string | null>(null);
  const [fullName, setFullName]   = useState('');
  const [title, setTitle]         = useState('');
  const [company, setCompany]     = useState('');
  const [bio, setBio]             = useState('');
  const [phone, setPhone]         = useState('');
  const [email, setEmail]         = useState('');
  const [slug, setSlug]           = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [isActive, setIsActive]   = useState(true);

  const [assignedCardCode, setAssignedCardCode] = useState<string | null>(null);
  const [tapCount, setTapCount]   = useState(0);
  const [recentTaps, setRecentTaps] = useState<TapEvent[]>([]);

  const [items, setItems]         = useState<LinkItem[]>([]);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl]     = useState('');
  const [linkVisibility, setLinkVisibility] = useState<'public' | 'tap'>('public');
  const [qrTitle, setQrTitle]     = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // ── Load profiles via server API ─────────────────────────────
  const selectionRequestRef = useRef(0);

  const selectProfileToEdit = async (prof: ProfileData) => {
    const requestId = ++selectionRequestRef.current;
    setSwitchingProfile(true);
    setProfileLoadError(null);

    // Update the identity fields immediately so the selected profile is clear
    // while its private links and telemetry load.
    setCurrentProfileId(prof.id);
    setActiveTab(prof.profile_type);
    setFullName(prof.full_name || '');
    setTitle(prof.title || '');
    setCompany(prof.company || '');
    setBio(prof.bio || '');
    setPhone(prof.phone || '');
    setEmail(prof.email || '');
    setSlug(prof.slug || '');
    setAvatarUrl(prof.avatar_url || '');
    setBannerUrl(prof.banner_url || '');
    setIsActive(prof.is_active ?? true);

    try {
      const token = await getToken();
      if (!token) throw new Error('Your session expired. Please sign in again.');

      const headers = { Authorization: `Bearer ${token}` };
      const [linksRes, telemetryRes] = await Promise.all([
        fetch(`/api/links?profileId=${encodeURIComponent(prof.id)}`, { headers }),
        fetch(
          `/api/dashboard/telemetry?profileId=${encodeURIComponent(prof.id)}`,
          { headers }
        ),
      ]);

      if (!linksRes.ok) {
        const linksJson = await linksRes.json().catch(() => ({}));
        throw new Error(linksJson.error || 'Could not load your links.');
      }

      if (!telemetryRes.ok) {
        const telemetryJson = await telemetryRes.json().catch(() => ({}));
        throw new Error(telemetryJson.error || 'Could not load your card activity.');
      }

      const [linksJson, telemetryJson] = await Promise.all([
        linksRes.json(),
        telemetryRes.json(),
      ]);

      // Ignore a slower response from an older profile selection.
      if (requestId !== selectionRequestRef.current) return;

      setItems(linksJson.links || []);
      setAssignedCardCode(telemetryJson.card?.card_code || null);
      setTapCount(telemetryJson.card?.tap_count || 0);
      setRecentTaps(telemetryJson.taps || []);
    } catch (err: unknown) {
      if (requestId !== selectionRequestRef.current) return;

      const msg = err instanceof Error ? err.message : 'Could not load this profile.';
      setItems([]);
      setAssignedCardCode(null);
      setTapCount(0);
      setRecentTaps([]);
      setProfileLoadError(msg);
    } finally {
      if (requestId === selectionRequestRef.current) {
        setSwitchingProfile(false);
      }
    }
  };

  const loadProfiles = useCallback(async () => {
    setProfileLoadError(null);
    const token = await getToken();
    if (!token) { setLoading(false); return; }

    try {
      const res = await fetch('/api/profile', {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Could not load your profiles.');
      }

      if (json.account) setUserAccount(json.account);

      const fetchedProfiles: ProfileData[] = json.profiles || [];
      setProfiles(fetchedProfiles);

      const target = fetchedProfiles.find(p => p.profile_type === presetParam) || fetchedProfiles[0];
      if (target) {
        await selectProfileToEdit(target);
      } else {
        setCurrentProfileId(null);
        setFullName('');
        setTitle('');
        setCompany('');
        setBio('');
        setPhone('');
        setEmail(json.account?.email || '');
        setSlug('');
        setAvatarUrl('');
        setBannerUrl('');
        setIsActive(true);
        setItems([]);
        setAssignedCardCode(null);
        setTapCount(0);
        setRecentTaps([]);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not load your profiles.';
      setProfileLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [presetParam]);

  useEffect(() => {
    document.title = 'PULSE | Dashboard';

    supabaseAuth.auth.getSession().then(({ data: { session } }) => {
      if (session) { loadProfiles(); }
      else { setLoading(false); }
    });

    const { data: { subscription } } = supabaseAuth.auth.onAuthStateChange((_event, session) => {
      if (session) { loadProfiles(); }
    });

    return () => subscription.unsubscribe();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasUnsavedProfileChanges = () => {
    const saved = profiles.find(p => p.id === currentProfileId);
    if (!saved) {
      return Boolean(fullName.trim() || slug.trim() || title.trim() || company.trim() || bio.trim() || phone.trim());
    }
    return (
      fullName !== (saved.full_name || '') ||
      title !== (saved.title || '') ||
      company !== (saved.company || '') ||
      bio !== (saved.bio || '') ||
      phone !== (saved.phone || '') ||
      email !== (saved.email || '') ||
      slug !== (saved.slug || '')
    );
  };

  const handleTabSwitch = async (type: 'PROFESSIONAL' | 'PERSONAL') => {
    if (type === activeTab || switchingProfile) return;

    if (hasUnsavedProfileChanges()) {
      const proceed = typeof window !== 'undefined'
        ? window.confirm('You have unsaved profile changes. Switch tabs and discard them?')
        : true;
      if (!proceed) return;
    }

    const existing = profiles.find(p => p.profile_type === type);
    if (existing) {
      await selectProfileToEdit(existing);
    } else {
      setActiveTab(type);
      setCurrentProfileId(null);
      setFullName('');
      setTitle('');
      setCompany('');
      setBio('');
      setPhone('');
      setEmail(userAccount?.email || '');
      setSlug('');
      setAvatarUrl('');
      setBannerUrl('');
      setIsActive(true);
      setItems([]);
      setAssignedCardCode(null);
      setTapCount(0);
      setRecentTaps([]);
      setProfileLoadError(null);
      setMessage(null);
    }
  };

  const handleRetryProfileLoad = async () => {
    const current = profiles.find(p => p.id === currentProfileId)
      || profiles.find(p => p.profile_type === activeTab);

    if (current) {
      await selectProfileToEdit(current);
    } else {
      await loadProfiles();
    }
  };

  // ── Private/Public toggle — via server API ───────────────────
  const handleToggleActive = async () => {
    if (!currentProfileId) return;
    const next = !isActive;
    setIsActive(next); // optimistic
    const result = await apiCall('/api/profile', 'PATCH', {
      profileId: currentProfileId,
      is_active: next,
    });
    if (result.error) {
      setIsActive(!next); // revert
      setMessage({ type: 'error', text: `Failed: ${result.error}` });
    } else {
      setMessage({ type: 'success', text: `Profile is now ${next ? 'public' : 'private'}.` });
      setProfiles(prev => prev.map(p =>
        p.id === currentProfileId ? { ...p, is_active: next } : p
      ));
    }
  };

  const handleSignOut = async () => {
    await supabaseAuth.auth.signOut();
    setUserAccount(null);
    setCurrentProfileId(null);
    setProfiles([]);
  };

  // ── File upload — authenticated server route ─────────────────
  const handleFileUpload = async (file: File, type: 'avatar' | 'banner' | 'qr') => {
    if (!currentProfileId) {
      setMessage({ type: 'error', text: 'Choose a profile before uploading.' });
      return;
    }
    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!supportedTypes.includes(file.type)) {
      setMessage({ type: 'error', text: 'Use a JPG, PNG, WebP, or GIF image.' });
      return;
    }
    if (file.size < 1 || file.size > 5 * 1024 * 1024) {
      setMessage({ type: 'error', text: 'Choose an image smaller than 5 MB.' });
      return;
    }
    setMessage(null);
    if (type === 'avatar') setUploadingAvatar(true);
    if (type === 'banner') setUploadingBanner(true);
    if (type === 'qr') setUploadingQr(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Your session expired. Please sign in again.');

      const form = new FormData();
      form.append('profileId', currentProfileId);
      form.append('type', type);
      form.append('file', file);

      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || `Upload failed (HTTP ${res.status}). Please try again.`);
      if (!result.publicUrl) throw new Error('The upload finished, but PULSE could not create an image link. Please try again.');

      if (type === 'avatar' || type === 'banner') {
        const fieldKey = type === 'avatar' ? 'avatar_url' : 'banner_url';
        const saveRes = await apiCall('/api/profile', 'PATCH', {
          profileId: currentProfileId,
          [fieldKey]: result.publicUrl,
        });
        if (saveRes.error) {
          throw new Error(`Uploaded image could not be saved: ${saveRes.error}`);
        }
        if (type === 'avatar') setAvatarUrl(result.publicUrl);
        if (type === 'banner') setBannerUrl(result.publicUrl);
        setProfiles(prev => prev.map(p =>
          p.id === currentProfileId ? { ...p, [fieldKey]: result.publicUrl } : p
        ));
        setMessage({ type: 'success', text: `${type === 'avatar' ? 'Avatar' : 'Banner'} updated and saved.` });
      } else {
        setQrImageUrl(result.publicUrl);
        setMessage({ type: 'success', text: 'QR image uploaded. Enter a title and click Add QR to save it.' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Upload failed. Please try again.';
      setMessage({ type: 'error', text: msg });
    } finally {
      setUploadingAvatar(false);
      setUploadingBanner(false);
      setUploadingQr(false);
    }
  };

  // ── Save or create identity — via server API ──────────────────
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    if (!currentProfileId) {
      const result = await apiCall('/api/profile', 'POST', {
        profile_type: activeTab,
        full_name: fullName,
        title,
        company,
        bio,
        phone,
        email,
        slug,
        is_active: isActive,
      });
      if (result.error || !result.profile) {
        setMessage({ type: 'error', text: result.error || 'Could not create profile.' });
      } else {
        const created: ProfileData = result.profile;
        setProfiles(prev => [...prev, created]);
        await selectProfileToEdit(created);
        setMessage({ type: 'success', text: 'Profile created. You can now add links and media.' });
      }
      setSaving(false);
      return;
    }

    const result = await apiCall('/api/profile', 'PATCH', {
      profileId: currentProfileId,
      full_name: fullName,
      title,
      company,
      bio,
      phone,
      email,
      slug,
      avatar_url: avatarUrl,
      banner_url: bannerUrl,
      is_active: isActive,
    });
    if (result.error) {
      setMessage({ type: 'error', text: `Save failed: ${result.error}` });
    } else {
      setMessage({ type: 'success', text: 'Profile saved. Live card updated.' });
      setProfiles(prev => prev.map(p =>
        p.id === currentProfileId
          ? { ...p, full_name: fullName, slug, title, company, bio, phone, email, avatar_url: avatarUrl, banner_url: bannerUrl, is_active: isActive }
          : p
      ));
    }
    setSaving(false);
  };

  // ── Add social link — via server API ─────────────────────────
  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProfileId || !linkTitle || !linkUrl) return;
    const result = await apiCall('/api/links', 'POST', {
      profile_id: currentProfileId,
      title: linkTitle,
      url: linkUrl,
      type: 'link',
      position: items.length + 1,
      visibility: linkVisibility,
    });
    if (result.error) {
      setMessage({ type: 'error', text: `Failed to add link: ${result.error}` });
    } else if (result.link) {
      setItems(prev => [...prev, result.link]);
      setLinkTitle(''); setLinkUrl(''); setLinkVisibility('public');
      setMessage({ type: 'success', text: 'Link added.' });
    }
  };

  // ── Add QR — via server API ───────────────────────────────────
  const handleAddQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProfileId || !qrTitle || !qrImageUrl) return;
    const result = await apiCall('/api/links', 'POST', {
      profile_id: currentProfileId,
      title: qrTitle,
      url: qrImageUrl,
      type: 'qr',
      position: items.length + 1,
    });
    if (result.error) {
      setMessage({ type: 'error', text: `Failed to add QR: ${result.error}` });
    } else if (result.link) {
      setItems(prev => [...prev, result.link]);
      setQrTitle(''); setQrImageUrl('');
      setMessage({ type: 'success', text: 'QR code added.' });
    }
  };

  const handleToggleLinkVisibility = async (id: string | undefined, visibility: 'public' | 'tap') => {
    if (!id || !currentProfileId) return;
    const result = await apiCall('/api/links', 'PATCH', {
      linkId: id,
      profileId: currentProfileId,
      visibility,
    });
    if (result.error) {
      setMessage({ type: 'error', text: `Failed to update link: ${result.error}` });
      return;
    }
    if (result.link) {
      setItems(prev => prev.map(item => item.id === id ? result.link : item));
      setMessage({ type: 'success', text: visibility === 'tap' ? 'Link set to Tap only.' : 'Link is now public.' });
    }
  };

  // ── Delete link — via server API ──────────────────────────────
  const handleDeleteItem = async (id?: string) => {
    if (!id || !currentProfileId) return;
    const result = await apiCall('/api/links', 'DELETE', {
      linkId: id,
      profileId: currentProfileId,
    });
    if (result.error) {
      setMessage({ type: 'error', text: `Failed to remove item: ${result.error}` });
      return;
    }
    setItems(prev => prev.filter(l => l.id !== id));
    setMessage({ type: 'success', text: 'Item removed.' });
  };

  const socialLinks = items.filter(i => i.type !== 'qr');
  const qrCodes     = items.filter(i => i.type === 'qr');

  if (loading) return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
      <p className="text-[12px] font-mono text-white/25 tracking-widest">Loading your identity...</p>
    </div>
  );

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] font-sans pb-20">
      <div className="max-w-2xl mx-auto px-5 pt-10 space-y-6">

        {/* Header */}
        <div className="flex items-start justify-between pb-6 border-b border-white/[0.06]">
          <div>
            <Link href="/" className="flex items-center gap-2 font-serif text-sm text-white/35 hover:text-white transition-colors mb-3">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M2 12h4l2-6 4 12 3-8 2 2h5" />
              </svg>
              PULSE
            </Link>
            <h1 className="font-serif text-2xl text-white">Your identity.</h1>
            {userAccount && (
              <p className="text-[12px] text-white/25 mt-1 font-mono">{userAccount.email}</p>
            )}
          </div>
          {userAccount && (
            <button onClick={handleSignOut} className="text-[12px] text-white/25 hover:text-white/50 transition-colors mt-1">
              Sign out
            </button>
          )}
        </div>

        {profileLoadError && (
          <div className="px-4 py-3 rounded-xl text-[13px] border border-red-900/50 bg-red-950/30 text-red-400 flex items-center justify-between gap-4">
            <span>{profileLoadError}</span>
            <button
              type="button"
              onClick={handleRetryProfileLoad}
              className="shrink-0 text-[12px] text-white/70 hover:text-white underline underline-offset-4"
            >
              Retry
            </button>
          </div>
        )}

        {/* Activation confirmation */}
        {justActivated && !message && (
          <div className="px-4 py-3 rounded-xl text-[13px] border border-emerald-800/50 bg-emerald-950/30 text-emerald-300">
            Your PULSE card is active. Customize your profile details below.
          </div>
        )}

        {/* Message */}
        {message && (
          <div className={`px-4 py-3 rounded-xl text-[13px] border ${
            message.type === 'success'
              ? 'bg-white/[0.04] border-white/10 text-white/70'
              : 'bg-red-950/30 border-red-900/50 text-red-400'
          }`}>
            {message.text}
          </div>
        )}

        {!userAccount ? (
          <div className="py-16 text-center space-y-4">
            <p className="font-serif text-xl text-white">You&rsquo;re not signed in.</p>
            <p className="text-[14px] text-white/40">Use your magic link or sign in through your portal.</p>
            <div className="flex items-center justify-center gap-4 pt-4">
              <Link href="/portal/professional/login"
                className="text-[13px] px-5 py-2.5 rounded-full bg-white text-black font-medium hover:bg-[#f2f0eb] transition-colors">
                Professional portal
              </Link>
              <Link href="/portal/personal/login"
                className="text-[13px] px-5 py-2.5 rounded-full bg-[#f2f0eb] text-black font-medium hover:bg-white transition-colors">
                Personal portal
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5">

            {/* Tab switcher */}
            <div className="grid grid-cols-2 gap-2 bg-[#141414] p-1.5 border border-white/[0.06] rounded-2xl">
              {(['PROFESSIONAL', 'PERSONAL'] as const).map(type => (
                <button
                  key={type}
                  onClick={() => handleTabSwitch(type)}
                  disabled={switchingProfile}
                  aria-pressed={activeTab === type}
                  className={`py-3 rounded-xl text-[13px] font-medium transition-all disabled:cursor-wait disabled:opacity-50 ${
                    activeTab === type ? 'bg-white text-black' : 'text-white/35 hover:text-white'
                  }`}
                >
                  {type === 'PROFESSIONAL' ? 'Professional' : 'Personal'}
                </button>
              ))}
            </div>

            {switchingProfile && (
              <p className="text-center text-[11px] font-mono text-white/25 tracking-widest">
                Loading {activeTab === 'PROFESSIONAL' ? 'professional' : 'personal'} profile…
              </p>
            )}

            {/* Privacy toggle */}
            {currentProfileId && (
              <div className="bg-[#141414] border border-white/[0.06] rounded-2xl p-5 flex items-center justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-white/60 animate-pulse' : 'bg-red-500/60'}`} />
                    <p className="text-[14px] text-white font-medium">{isActive ? 'Public' : 'Private'}</p>
                  </div>
                  <p className="text-[12px] text-white/30">
                    {isActive ? `Live at /p/${slug}` : 'Card shows a locked screen when tapped'}
                  </p>
                </div>
                <button
                  onClick={handleToggleActive}
                  className={`px-4 py-2 rounded-xl text-[12px] font-medium border transition-colors ${
                    isActive
                      ? 'bg-white/[0.04] border-white/10 text-white/50 hover:text-white'
                      : 'bg-white text-black border-transparent'
                  }`}
                >
                  {isActive ? 'Set private' : 'Make public'}
                </button>
              </div>
            )}

            {/* Card + telemetry */}
            <div className="bg-[#141414] border border-white/[0.06] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-mono text-white/25 tracking-widest mb-1">HARDWARE CARD</p>
                  <p className="font-mono text-sm text-white">{assignedCardCode || 'No card paired'}</p>
                </div>
                <Link href="/activate"
                  className="text-[12px] text-white/35 hover:text-white transition-colors border-b border-white/15 pb-px">
                  {assignedCardCode ? 'Pair another' : 'Pair card'}
                </Link>
              </div>

              <div className="border-t border-white/[0.06] pt-4 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] font-mono text-white/25 tracking-widest mb-1">TOTAL TAPS</p>
                  <p className="font-serif text-3xl text-white">{tapCount}</p>
                </div>
                <div>
                  <p className="text-[10px] font-mono text-white/25 tracking-widest mb-2">RECENT TAPS</p>
                  {recentTaps.length > 0 ? (
                    <div className="space-y-1">
                      {recentTaps.map(tap => (
                        <div key={tap.id} className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-[11px] text-white/40 block">
                              {tap.city && tap.country ? `${tap.city}, ${tap.country}` : 'Unknown location'}
                            </span>
                            <span className="text-[10px] text-white/20 font-mono">
                              {parseDevice(tap.user_agent)}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-white/20 whitespace-nowrap">
                            {new Date(tap.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[12px] text-white/20">No taps yet</p>
                  )}
                </div>
              </div>
            </div>

            {/* Identity details */}
            <form onSubmit={handleSaveProfile} className="bg-[#141414] border border-white/[0.06] rounded-2xl p-5 space-y-5">
              <div>
                <h2 className="font-serif text-lg text-white">
                  {currentProfileId
                    ? 'Identity details'
                    : `Create your ${activeTab === 'PROFESSIONAL' ? 'professional' : 'personal'} profile`}
                </h2>
                {!currentProfileId && (
                  <p className="text-[12px] text-white/35 mt-1">
                    Enter a display name and URL slug to set up this identity. You can upload photos and add links right after.
                  </p>
                )}
              </div>

              {currentProfileId && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-white/[0.06]">
                  <Field label="Avatar" htmlFor="dashboard-avatar">
                    <input id="dashboard-avatar" type="file" accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={uploadingAvatar}
                      onChange={e => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = '';
                        if (file) void handleFileUpload(file, 'avatar');
                      }}
                      className="block w-full text-[12px] text-white/45 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-[11px] file:font-medium file:bg-white/10 file:text-white/80 cursor-pointer"
                    />
                    {avatarUrl && <img src={avatarUrl} alt="Avatar" className="w-8 h-8 rounded-full object-cover border border-white/10 mt-1" />}
                  </Field>
                  <Field label="Banner" htmlFor="dashboard-banner">
                    <input id="dashboard-banner" type="file" accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={uploadingBanner}
                      onChange={e => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = '';
                        if (file) void handleFileUpload(file, 'banner');
                      }}
                      className="block w-full text-[12px] text-white/45 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-[11px] file:font-medium file:bg-white/10 file:text-white/80 cursor-pointer"
                    />
                    {bannerUrl && <img src={bannerUrl} alt="Banner" className="w-14 h-8 rounded-lg object-cover border border-white/10 mt-1" />}
                  </Field>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Display name" htmlFor="dashboard-full-name">
                  <input id="dashboard-full-name" value={fullName} onChange={e => setFullName(e.target.value)} required className={inputCls} />
                </Field>
                <Field label={`URL slug (/p/${slug || '...'})`} htmlFor="dashboard-slug">
                  <input id="dashboard-slug" value={slug} onChange={e => setSlug(e.target.value)} required placeholder="your-name" className={inputCls} />
                </Field>
                <Field label={activeTab === 'PROFESSIONAL' ? 'Job title' : 'Persona'} htmlFor="dashboard-title">
                  <input id="dashboard-title" value={title} onChange={e => setTitle(e.target.value)} className={inputCls} />
                </Field>
                <Field label={activeTab === 'PROFESSIONAL' ? 'Company' : 'Affiliation'} htmlFor="dashboard-company">
                  <input id="dashboard-company" value={company} onChange={e => setCompany(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Phone" htmlFor="dashboard-phone">
                  <input id="dashboard-phone" value={phone} onChange={e => setPhone(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Email" htmlFor="dashboard-email">
                  <input id="dashboard-email" type="email" value={email} onChange={e => setEmail(e.target.value)} className={inputCls} />
                </Field>
              </div>

              <Field label="Bio" htmlFor="dashboard-bio">
                <textarea id="dashboard-bio" value={bio} rows={3} onChange={e => setBio(e.target.value)} className={inputCls} />
              </Field>

              <button type="submit" disabled={saving}
                className="w-full py-3.5 rounded-xl bg-white text-black text-[13px] font-semibold hover:bg-[#f2f0eb] transition-colors disabled:opacity-40">
                {saving ? 'Saving…' : currentProfileId ? 'Save changes' : 'Create profile'}
              </button>
            </form>

            {/* Social links */}
            {currentProfileId && (
            <div className="bg-[#141414] border border-white/[0.06] rounded-2xl p-5 space-y-4">
              <div><h2 className="font-serif text-lg text-white">Social links</h2><p className="text-[12px] text-white/45 mt-1">Choose whether each link is visible to anyone or only after a PULSE tap.</p></div>
              <form onSubmit={handleAddLink} className="flex flex-col sm:flex-row gap-3">
                <input
                  placeholder="Title (e.g. LinkedIn)"
                  aria-label="Link title"
                  value={linkTitle} onChange={e => setLinkTitle(e.target.value)}
                  className="flex-1 bg-[#1a1a1a] border border-white/[0.08] rounded-xl px-4 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/25"
                />
                <input
                  placeholder="URL"
                  aria-label="Link URL"
                  value={linkUrl} onChange={e => setLinkUrl(e.target.value)}
                  className="flex-1 bg-[#1a1a1a] border border-white/[0.08] rounded-xl px-4 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/25"
                />
                <select
                  value={linkVisibility}
                  onChange={e => setLinkVisibility(e.target.value as 'public' | 'tap')}
                  aria-label="Link visibility"
                  className="bg-[#1a1a1a] border border-white/[0.08] rounded-xl px-3 py-2.5 text-[12px] text-white focus:outline-none focus:border-white/25"
                >
                  <option value="public">Public</option>
                  <option value="tap">Tap only</option>
                </select>
                <button type="submit"
                  className="px-5 py-2.5 rounded-xl bg-white text-black text-[13px] font-medium hover:bg-[#f2f0eb] transition-colors whitespace-nowrap">
                  Add
                </button>
              </form>

              <div className="space-y-2">
                {socialLinks.length > 0 ? socialLinks.map(item => (
                  <div key={item.id} className="flex items-center justify-between gap-3 bg-[#1a1a1a] border border-white/[0.06] rounded-xl px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] text-white truncate">{item.title}</p>
                      <p className="text-[11px] text-white/40 truncate">{item.url}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <select
                        value={item.visibility || 'public'}
                        onChange={e => handleToggleLinkVisibility(item.id, e.target.value as 'public' | 'tap')}
                        aria-label={`${item.title} visibility`}
                        className="bg-[#222] border border-white/[0.08] rounded-lg px-2 py-1.5 text-[11px] text-white/80 focus:outline-none"
                      >
                        <option value="public">Public</option>
                        <option value="tap">Tap only</option>
                      </select>
                      <button type="button" onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Remove link: ${item.title}`}
                        className="text-[12px] text-white/45 hover:text-red-400 transition-colors">
                        Remove
                      </button>
                    </div>
                  </div>
                )) : (
                  <p className="text-[12px] text-white/35 text-center py-3">No links yet.</p>
                )}
              </div>
            </div>
            )}

            {/* Payment QRs */}
            {currentProfileId && (
            <div className="bg-[#141414] border border-white/[0.06] rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="font-serif text-lg text-white">Payment QR codes</h2>
                <p className="text-[12px] text-white/45 mt-1">Uploaded QR images stay private and appear only after a physical PULSE tap.</p>
              </div>
              <form onSubmit={handleAddQr} className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    placeholder="Title (e.g. GCash)"
                    aria-label="QR code title"
                    value={qrTitle} onChange={e => setQrTitle(e.target.value)}
                    className="flex-1 bg-[#1a1a1a] border border-white/[0.08] rounded-xl px-4 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/25"
                  />
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif"
                    aria-label="Upload QR code image"
                    disabled={uploadingQr}
                    onChange={e => {
                      const file = e.currentTarget.files?.[0];
                      e.currentTarget.value = '';
                      if (file) void handleFileUpload(file, 'qr');
                    }}
                    className="flex-1 text-[12px] text-white/45 file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-[11px] file:font-medium file:bg-white/10 file:text-white/80 cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  {qrImageUrl ? (
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img src={qrImageUrl} alt="Uploaded QR preview" className="w-10 h-10 rounded-lg object-cover bg-white border border-white/15 shrink-0" />
                      <span className="text-[12px] text-emerald-300 truncate">QR ready to save</span>
                    </div>
                  ) : (
                    <p className="text-[12px] text-white/35">
                      {uploadingQr ? 'Uploading QR image…' : 'Upload a JPG, PNG, WebP, or GIF image (max 5 MB).'}
                    </p>
                  )}
                  <button type="submit" disabled={!qrTitle || !qrImageUrl || uploadingQr}
                    className="px-5 py-2.5 rounded-xl bg-white text-black text-[13px] font-medium hover:bg-[#f2f0eb] transition-colors disabled:opacity-40 whitespace-nowrap shrink-0">
                    Add QR
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {qrCodes.length > 0 ? qrCodes.map(item => (
                  <div key={item.id} className="flex items-center justify-between bg-[#1a1a1a] border border-white/[0.06] rounded-xl px-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img src={item.url} alt={item.title} className="w-9 h-9 rounded-lg object-cover bg-white border border-white/10 shrink-0" />
                      <p className="text-[13px] text-white truncate">{item.title}</p>
                    </div>
                    <button type="button" onClick={() => handleDeleteItem(item.id)}
                      aria-label={`Remove QR code: ${item.title}`}
                      className="text-[12px] text-white/45 hover:text-red-400 transition-colors pl-4 shrink-0">
                      Remove
                    </button>
                  </div>
                )) : (
                  <p className="text-[12px] text-white/35 text-center py-3">No QR codes yet.</p>
                )}
              </div>
            </div>
            )}

            {currentProfileId && slug && (
              <div className="text-center pt-2 pb-4">
                <a href={`/p/${slug}`} target="_blank" rel="noreferrer"
                  className="text-[13px] text-white/35 hover:text-white transition-colors border-b border-white/15 pb-px">
                  View your live card →
                </a>
              </div>
            )}

          </div>
        )}
      </div>
    </main>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <p className="text-[12px] font-mono text-white/25 tracking-widest">Loading...</p>
      </div>
    }>
      <DashboardContent />
    </Suspense>
  );
}
