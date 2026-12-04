'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

interface HardwareCard {
  id: string;
  card_code: string;
  status: string;
  profile_id: string | null;
  tap_count: number;
  created_at: string;
  pending_card_code: string | null;
  pending_card_code_created_at: string | null;
  profiles?: { full_name?: string; email?: string; slug?: string; account_id?: string } | null;
  nfc_protection_status?: 'UNPROTECTED' | 'PASSWORD_ISSUED' | 'PROTECTED';
  nfc_password_issued_at?: string | null;
  nfc_protected_at?: string | null;
}

interface ConfirmModal {
  type: 'disable' | 'enable' | 'release' | 'delete-user';
  card: HardwareCard;
  label: string;
  description: string;
  confirmLabel: string;
  danger: boolean;
}

async function adminFetch(url: string, method: string, body: object) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res;
}

export default function AdminDashboardClient() {
  const [cards, setCards]     = useState<HardwareCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch]   = useState('');
  const [tab, setTab]         = useState<'cards' | 'users' | 'activations' | 'activity'>('cards');
  const [actions, setActions] = useState<{ id: string; action: string; card_code: string | null; detail: string | null; created_at: string }[]>([]);
  const [activations, setActivations] = useState<{
    id: string;
    email: string;
    full_name: string;
    slug: string;
    profile_type: string;
    status: string;
    created_at: string;
    verified_at: string | null;
    completed_at: string | null;
    expires_at: string;
    hardware_cards: { card_code: string } | null;
  }[]>([]);
  const [confirm, setConfirm] = useState<ConfirmModal | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [working, setWorking] = useState(false);
  const [activationCredential, setActivationCredential] = useState<{ cardCode: string; secret: string } | null>(null);
  const [nfcCredential, setNfcCredential] = useState<{ cardCode: string; password: string } | null>(null);

  const fetchCards = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/admin/cards');
      if (!res.ok) throw new Error('Could not load fleet data.');
      const { cards: data } = await res.json();
      setCards(data || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load fleet data.');
    } finally {
      setLoading(false);
    }
  };

  const fetchActions = async () => {
    try {
      const res = await fetch('/api/admin/activity');
      if (!res.ok) throw new Error('Could not load activity.');
      const { actions: data, activations: actData } = await res.json();
      setActions(data || []);
      setActivations(actData || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load activity.');
    }
  };


  const handleLogout = async () => {
    await fetch('/api/admin/logout', { method: 'POST' });
    window.location.href = '/admin/login';
  };

  useEffect(() => {
    document.title = 'PULSE | Fleet Command';
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchCards();
    fetchActions();
  }, []);

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 4000);
  };

  const handleRotate = async (card: HardwareCard, action: 'prepare' | 'finalize' | 'discard') => {
    if (working) return;

    if (
      action === 'finalize' &&
      !window.confirm('Only finalize after the physical NFC/QR payload has been rewritten and tested. Continue?')
    ) {
      return;
    }

    if (
      action === 'discard' &&
      !window.confirm('Discard the pending replacement code? The current card code will remain active.')
    ) {
      return;
    }
    setWorking(true);
    setMessage(null);

    const res = await adminFetch(`/api/admin/cards/${card.id}/rotate`, 'POST', { action });
    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      showMessage('error', body.error || 'Card rotation failed.');
    } else if (action === 'prepare') {
      showMessage(
        'success',
        `Replacement prepared: ${body.card?.pending_card_code || 'code generated'}. Encode and verify the physical NFC/QR before finalizing.`
      );
      fetchCards();
      fetchActions();
    } else if (action === 'finalize') {
      showMessage('success', 'Card rotation finalized. The previous code is no longer valid.');
      fetchCards();
      fetchActions();
    } else {
      showMessage('success', 'Pending card rotation discarded. The current code remains active.');
      fetchCards();
      fetchActions();
    }

    setWorking(false);
  };

  const handleIssueActivationSecret = async (card: HardwareCard) => {
    if (working) return;
    if (!window.confirm(`Issue a new activation secret for ${card.card_code}? Any previous activation secret for this unclaimed card will stop working.`)) {
      return;
    }
    setWorking(true);
    setMessage(null);
    const res = await adminFetch(`/api/admin/cards/${card.id}/rotate`, 'POST', { action: 'issue_activation_secret' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      showMessage('error', body.error || 'Could not issue activation secret.');
    } else if (body.activationSecret) {
      setActivationCredential({ cardCode: card.card_code, secret: body.activationSecret });
      showMessage('success', 'New activation secret issued. Copy it now; PULSE will not display it again.');
      fetchCards();
      fetchActions();
    } else {
      showMessage('error', 'Activation secret was issued but was not returned. Do not proceed until a new secret is visible.');
    }
    setWorking(false);
  };

  const handleNfcAction = async (
    card: HardwareCard,
    action: 'issue_nfc_password' | 'get_nfc_password' | 'mark_nfc_protected' | 'mark_nfc_unprotected'
  ) => {
    if (working) return;

    if (action === 'mark_nfc_protected') {
      if (!window.confirm(
        'Only mark this card PROTECTED after NFC Tools confirms password protection is enabled and an unauthenticated write has failed.'
      )) return;
    }

    if (action === 'mark_nfc_unprotected') {
      if (!window.confirm(
        'Only mark this card UNPROTECTED after the password has actually been removed from the physical NTAG215.'
      )) return;
    }

    setWorking(true);
    setMessage(null);

    const res = await adminFetch(`/api/admin/cards/${card.id}/rotate`, 'POST', { action });
    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      showMessage('error', body.error || 'NFC protection action failed.');
    } else if (action === 'issue_nfc_password' || action === 'get_nfc_password') {
      if (body.nfcPassword) {
        setNfcCredential({ cardCode: card.card_code, password: body.nfcPassword });
        showMessage(
          'success',
          action === 'issue_nfc_password'
            ? 'NFC password issued. Use NFC Tools Hex Password mode to protect this physical NTAG215.'
            : 'NFC password retrieved. Handle it as a physical-card credential.'
        );
        fetchCards();
        fetchActions();
      } else {
        showMessage('error', 'NFC password was not returned. Do not proceed.');
      }
    } else {
      showMessage(
        'success',
        action === 'mark_nfc_protected'
          ? 'Card marked physically protected.'
          : 'Card marked physically unprotected.'
      );
      fetchCards();
      fetchActions();
    }

    setWorking(false);
  };

  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (working) return;
    setWorking(true);
    setMessage(null);
    const res = await adminFetch('/api/admin/cards', 'POST', {});
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      showMessage('error', body.error || 'Failed to register card.');
    } else {
      showMessage('success', `Card ${body.card?.card_code || 'generated card'} registered.`);
      if (body.activationSecret && body.card?.card_code) {
        setActivationCredential({ cardCode: body.card.card_code, secret: body.activationSecret });
      }
      fetchCards();
      fetchActions();
    }
    setWorking(false);
  };

  const handleConfirm = async () => {
    if (!confirm || working) return;
    setWorking(true);
    const { type, card } = confirm;

    if (type === 'delete-user') {
      const res = await adminFetch('/api/admin/users', 'DELETE', {
        account_id: card.profiles?.account_id,
        card_code: card.card_code,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showMessage('error', body.error || 'Failed to delete user.');
      } else {
        showMessage('success', `User deleted. ${card.card_code} is ready for a new owner.`);
        fetchCards();
        fetchActions();
      }
    } else {
      const actionMap = { disable: 'disable', enable: 'enable', release: 'release' } as const;
      const res = await adminFetch('/api/admin/cards', 'PATCH', {
        card_id: card.id,
        action: actionMap[type as 'disable' | 'enable' | 'release'],
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showMessage('error', body.error || 'Action failed.');
      } else {
        if (type === 'release' && body.activationSecret) {
          setActivationCredential({ cardCode: card.card_code, secret: body.activationSecret });
        }
        const msg =
          type === 'disable' ? `${card.card_code} disabled.` :
          type === 'enable'  ? `${card.card_code} enabled.` :
          `${card.card_code} released — now transferable.`;
        showMessage('success', msg);
        fetchCards();
        fetchActions();
      }
    }

    setConfirm(null);
    setWorking(false);
  };

  const openDisable = (card: HardwareCard) => setConfirm({
    type: 'disable', card,
    label: 'Disable card',
    description: `${card.card_code} will stop responding immediately. Anyone who taps it will see the deactivated screen.`,
    confirmLabel: 'Yes, disable',
    danger: true,
  });

  const openEnable = (card: HardwareCard) => setConfirm({
    type: 'enable', card,
    label: 'Enable card',
    description: `${card.card_code} will become active again and route to its linked profile.`,
    confirmLabel: 'Yes, enable',
    danger: false,
  });

  const openRelease = (card: HardwareCard) => setConfirm({
    type: 'release', card,
    label: 'Release card',
    description: `This will unlink ${card.card_code} from its current user and reset it to UNCLAIMED. The card becomes transferable to a new user. The user account is not deleted.`,
    confirmLabel: 'Yes, release card',
    danger: true,
  });

  const openDeleteUser = (card: HardwareCard) => setConfirm({
    type: 'delete-user', card,
    label: 'Delete user',
    description: `This permanently deletes ${card.profiles?.full_name || 'this user'}'s PULSE account, removes the login identity, clears private profile data, and releases ${card.card_code} for a new owner. The physical NFC protection state is not changed. This cannot be undone.`,
    confirmLabel: 'Yes, delete user',
    danger: true,
  });

  const filtered = cards.filter(c => {
    const q = search.toLowerCase();
    return (
      c.card_code.toLowerCase().includes(q) ||
      c.profiles?.full_name?.toLowerCase().includes(q) ||
      c.profiles?.email?.toLowerCase().includes(q) ||
      c.profiles?.slug?.toLowerCase().includes(q)
    );
  });

  const users = cards
    .filter(c => c.profiles?.email)
    .map(c => ({ ...c.profiles!, card_code: c.card_code, card_id: c.id, status: c.status, tap_count: c.tap_count, card: c }));

  const counts = {
    total: cards.length,
    active: cards.filter(c => c.status === 'ACTIVE').length,
    unclaimed: cards.filter(c => c.status === 'UNCLAIMED').length,
    deactivated: cards.filter(c => c.status === 'DEACTIVATED').length,
  };

  if (loading) return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
      <p className="text-[12px] font-mono text-white/25 tracking-widest">Loading fleet data...</p>
    </div>
  );

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-[#f2f0eb] font-sans">

      {/* One-time activation credential modal */}
      {activationCredential && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-6">
          <div className="bg-[#141414] border border-white/10 rounded-2xl p-7 max-w-md w-full space-y-5">
            <div>
              <p className="font-mono text-[10px] text-white/25 tracking-widest mb-2 uppercase">One-time credential</p>
              <h2 className="font-serif text-xl text-white">Activation secret for {activationCredential.cardCode}</h2>
              <p className="text-[13px] text-white/40 mt-2 leading-relaxed">
                Give this secret to the card owner through a trusted handoff. It is never stored in plaintext and will not be shown again after this window is closed.
              </p>
            </div>
            <div className="bg-black/40 border border-white/[0.08] rounded-xl p-4 font-mono text-[13px] text-white break-all select-all">
              {activationCredential.secret}
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => navigator.clipboard?.writeText(activationCredential.secret)}
                className="flex-1 py-3 rounded-xl bg-white text-black text-[13px] font-semibold hover:bg-[#f2f0eb]"
              >
                Copy secret
              </button>
              <button
                onClick={() => setActivationCredential(null)}
                className="flex-1 py-3 rounded-xl border border-white/[0.08] text-white/60 text-[13px] hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* One-time/retrieved NFC credential modal */}
      {nfcCredential && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/80 backdrop-blur-sm p-6">
          <div className="bg-[#141414] border border-white/10 rounded-2xl p-7 max-w-md w-full space-y-5">
            <div>
              <p className="font-mono text-[10px] text-white/25 tracking-widest mb-2 uppercase">Physical card credential</p>
              <h2 className="font-serif text-xl text-white">NFC password for {nfcCredential.cardCode}</h2>
              <p className="text-[13px] text-white/40 mt-2 leading-relaxed">
                This is the 4-byte NTAG21x password. In NFC Tools, use the Hex Password option so these 4 raw bytes are written to the tag. Never put this password in the public NFC URL.
              </p>
            </div>
            <div className="bg-black/40 border border-white/[0.08] rounded-xl p-4 font-mono text-[15px] tracking-[0.2em] text-white break-all select-all">
              {nfcCredential.password}
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => navigator.clipboard?.writeText(nfcCredential.password)}
                className="flex-1 py-3 rounded-xl bg-white text-black text-[13px] font-semibold hover:bg-[#f2f0eb]"
              >
                Copy password
              </button>
              <button
                onClick={() => setNfcCredential(null)}
                className="flex-1 py-3 rounded-xl border border-white/[0.08] text-white/60 text-[13px] hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm modal */}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-6">
          <div className="bg-[#141414] border border-white/10 rounded-2xl p-7 max-w-sm w-full space-y-5">
            <div>
              <p className="font-mono text-[10px] text-white/25 tracking-widest mb-2 uppercase">
                {confirm.label}
              </p>
              <h2 className="font-serif text-xl text-white">{confirm.label}?</h2>
              <p className="text-[13px] text-white/40 mt-2 leading-relaxed">{confirm.description}</p>
              {confirm.card.profiles?.full_name && confirm.type !== 'delete-user' && (
                <p className="text-[12px] font-mono text-white/30 mt-2">
                  Linked to: {confirm.card.profiles.full_name}
                </p>
              )}
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirm(null)}
                disabled={working}
                className="flex-1 py-3 rounded-xl border border-white/[0.08] text-white/50 text-[13px] hover:text-white transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirm}
                disabled={working}
                className={`flex-1 py-3 rounded-xl text-[13px] font-semibold transition-colors disabled:opacity-50 ${
                  confirm.danger
                    ? 'bg-red-500/90 text-white hover:bg-red-500'
                    : 'bg-white text-black hover:bg-[#f2f0eb]'
                }`}
              >
                {working ? 'Working…' : confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-6 py-12 space-y-8">

        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/[0.06] pb-8">
          <div>
            <Link href="/" className="flex items-center gap-2 font-serif text-sm text-white/35 hover:text-white transition-colors mb-4">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M2 12h4l2-6 4 12 3-8 2 2h5" />
              </svg>
              PULSE
            </Link>
            <p className="font-mono text-[10px] text-white/25 tracking-widest mb-2">ADMIN</p>
            <h1 className="font-serif text-3xl text-white">Fleet Command.</h1>
            <p className="text-[13px] text-white/35 mt-1">Manage all hardware cards and users.</p>
          <button
            onClick={handleLogout}
            className="mt-4 text-[11px] font-mono text-white/20 hover:text-red-400/70 transition-colors tracking-widest"
          >
            SIGN OUT →
          </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-center">
            {[
              { label: 'Total',     value: counts.total },
              { label: 'Active',    value: counts.active },
              { label: 'Unclaimed', value: counts.unclaimed },
              { label: 'Disabled',  value: counts.deactivated },
            ].map(({ label, value }) => (
              <div key={label} className="bg-[#141414] border border-white/[0.06] rounded-xl px-4 py-3">
                <p className="text-[10px] font-mono text-white/25 tracking-wider">{label}</p>
                <p className="font-serif text-xl text-white mt-0.5">{value}</p>
              </div>
            ))}
          </div>
        </div>

        {loadError && (
          <div className="px-4 py-3 rounded-xl text-[13px] border border-red-900/50 bg-red-950/30 text-red-400 flex items-center justify-between gap-4">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => { fetchCards(); fetchActions(); }}
              className="shrink-0 text-[12px] text-white/70 hover:text-white underline underline-offset-4"
            >
              Retry
            </button>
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

        {/* Register card */}
        <div className="space-y-3">
          <h2 className="font-serif text-lg text-white">Register new card</h2>
          <p className="text-[12px] text-white/35">PULSE generates a secure card code automatically.</p>
          <form onSubmit={handleAddCard} className="flex gap-3">
            <button type="submit" disabled={working}
              className="px-6 py-3 rounded-xl bg-white text-black text-[13px] font-semibold hover:bg-[#f2f0eb] transition-colors disabled:opacity-50">
              {working ? 'Generating…' : 'Generate & register card'}
            </button>
          </form>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between">
          <div className="flex gap-1 bg-[#141414] border border-white/[0.06] rounded-xl p-1">
            {(['cards', 'users', 'activations', 'activity'] as const).map(t => (
              <button key={t} onClick={() => setTab(t)}
                className={`px-5 py-2 rounded-lg text-[13px] font-medium transition-colors capitalize ${
                  tab === t ? 'bg-white text-black' : 'text-white/35 hover:text-white'
                }`}>
                {t === 'cards' ? `Cards (${counts.total})` : t === 'users' ? `Users (${users.length})` : t === 'activations' ? `Activations (${activations.length})` : 'Activity'}
              </button>
            ))}
          </div>
          {tab !== 'activity' && (
            <input
              type="search" value={search} aria-label="Search"
              onChange={e => setSearch(e.target.value)}
              placeholder={tab === 'cards' ? 'Search card, name, email…' : tab === 'activations' ? 'Search email, card, status…' : 'Search name or email…'}
              className="bg-[#141414] border border-white/[0.08] text-white rounded-xl px-4 py-2 text-[12px] placeholder:text-white/20 focus:outline-none focus:border-white/20 w-56"
            />
          )}
        </div>

        {/* Cards table */}
        {tab === 'cards' && (
          <div className="rounded-2xl border border-white/[0.06] overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#141414] text-white/25 font-mono text-[10px] tracking-widest border-b border-white/[0.06]">
                <tr>
                  <th className="px-5 py-3">Card</th>
                  <th className="px-5 py-3">Owner</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Taps</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filtered.length > 0 ? filtered.map(card => (
                  <tr key={card.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-5 py-4 font-mono font-bold text-white">
                      <div>{card.card_code}</div>
                      {card.nfc_protection_status && (
                        <div className="mt-1 text-[10px] font-normal text-white/25">
                          NFC: {card.nfc_protection_status}
                        </div>
                      )}
                      {card.pending_card_code && (
                        <div className="mt-1 text-[10px] font-normal text-amber-300/70">
                          Pending: {card.pending_card_code}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      {card.profiles?.full_name ? (
                        <div>
                          <p className="text-white/80">{card.profiles.full_name}</p>
                          <p className="text-white/30 text-[11px]">{card.profiles.email}</p>
                        </div>
                      ) : (
                        <span className="text-white/20">—</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono ${
                        card.status === 'ACTIVE'      ? 'bg-white/5 text-white/70 border border-white/10' :
                        card.status === 'UNCLAIMED'   ? 'bg-white/[0.03] text-white/30 border border-white/[0.06]' :
                        'bg-red-950/30 text-red-400/70 border border-red-900/30'
                      }`}>
                        <span className={`w-1 h-1 rounded-full ${
                          card.status === 'ACTIVE'    ? 'bg-white/60 animate-pulse' :
                          card.status === 'UNCLAIMED' ? 'bg-white/20' : 'bg-red-500/50'
                        }`} />
                        {card.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-white/40 font-mono">{card.tap_count || 0}</td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex gap-2 justify-end">
                        {card.status === 'UNCLAIMED' && (
                          <button
                            onClick={() => handleIssueActivationSecret(card)}
                            disabled={working}
                            title="Issue the separate credential required to activate this card."
                            className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-white/5 text-white/60 hover:bg-white/10 border border-white/[0.06] transition-colors disabled:opacity-50"
                          >
                            Issue activation secret
                          </button>
                        )}
                        {(card.status === 'UNCLAIMED' || card.status === 'ACTIVE') && (
                          <details className="relative">
                            <summary className="list-none cursor-pointer px-3 py-1.5 rounded-lg text-[11px] font-medium bg-white/5 text-white/45 hover:bg-white/10 hover:text-white/70 border border-white/[0.06] transition-colors">
                              Advanced hardware
                            </summary>
                            <div className="absolute right-0 top-full z-20 mt-2 min-w-56 p-2 rounded-xl bg-[#141414] border border-white/10 shadow-2xl">
                              <p className="px-2 py-1.5 text-[9px] font-mono uppercase tracking-widest text-white/20">
                                Physical NFC controls
                              </p>
                              {card.nfc_protection_status === 'UNPROTECTED' && (
                                <button
                                  onClick={() => handleNfcAction(card, 'issue_nfc_password')}
                                  disabled={working}
                                  title="Generate a unique NTAG21x password for this physical card."
                                  className="w-full text-left px-3 py-2 rounded-lg text-[11px] text-white/60 hover:bg-white/5 hover:text-white disabled:opacity-50"
                                >
                                  Issue NFC password
                                </button>
                              )}
                              {card.nfc_protection_status === 'PASSWORD_ISSUED' && (
                                <>
                                  <button
                                    onClick={() => handleNfcAction(card, 'get_nfc_password')}
                                    disabled={working}
                                    className="w-full text-left px-3 py-2 rounded-lg text-[11px] text-white/60 hover:bg-white/5 hover:text-white disabled:opacity-50"
                                  >
                                    Show NFC password
                                  </button>
                                  <button
                                    onClick={() => handleNfcAction(card, 'mark_nfc_protected')}
                                    disabled={working}
                                    className="w-full text-left px-3 py-2 rounded-lg text-[11px] text-white/60 hover:bg-white/5 hover:text-white disabled:opacity-50"
                                  >
                                    Mark protected
                                  </button>
                                </>
                              )}
                              {card.nfc_protection_status === 'PROTECTED' && (
                                <>
                                  <button
                                    onClick={() => handleNfcAction(card, 'get_nfc_password')}
                                    disabled={working}
                                    className="w-full text-left px-3 py-2 rounded-lg text-[11px] text-white/60 hover:bg-white/5 hover:text-white disabled:opacity-50"
                                  >
                                    Show NFC password
                                  </button>
                                  <button
                                    onClick={() => handleNfcAction(card, 'mark_nfc_unprotected')}
                                    disabled={working}
                                    className="w-full text-left px-3 py-2 rounded-lg text-[11px] text-amber-400/80 hover:bg-amber-950/30 disabled:opacity-50"
                                  >
                                    Mark unprotected
                                  </button>
                                </>
                              )}
                            </div>
                          </details>
                        )}
                        {card.status === 'ACTIVE' && (
                          <>
                            <button onClick={() => openRelease(card)}
                              className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-amber-950/40 text-amber-400/80 hover:bg-amber-950/70 border border-amber-900/30 transition-colors">
                              Release
                            </button>
                            <button onClick={() => openDisable(card)}
                              className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-red-950/40 text-red-400/80 hover:bg-red-950/70 border border-red-900/30 transition-colors">
                              Disable
                            </button>
                          </>
                        )}
                        {card.status === 'DEACTIVATED' && (
                          <button onClick={() => openEnable(card)}
                            className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-white/5 text-white/50 hover:bg-white/10 border border-white/[0.06] transition-colors">
                            Enable
                          </button>
                        )}
                        {card.pending_card_code ? (
                          <>
                            <button
                              onClick={() => handleRotate(card, 'finalize')}
                              disabled={working}
                              title="Only finalize after the physical NFC/QR payload has been rewritten and tested."
                              className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-white/5 text-white/70 hover:bg-white/10 border border-white/10 transition-colors disabled:opacity-50"
                            >
                              Finalize rotation
                            </button>
                            <button
                              onClick={() => handleRotate(card, 'discard')}
                              disabled={working}
                              className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-red-950/30 text-red-400/80 hover:bg-red-950/60 border border-red-900/30 transition-colors disabled:opacity-50"
                            >
                              Discard
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => handleRotate(card, 'prepare')}
                            disabled={working}
                            title="Generates a replacement code without invalidating the current code. Active cards remain live until finalization."
                            className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-white/5 text-white/50 hover:bg-white/10 border border-white/[0.06] transition-colors disabled:opacity-50"
                          >
                            Prepare rotation
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-white/20 font-mono text-[11px]">
                      No cards found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Users table */}
        {tab === 'users' && (
          <div className="rounded-2xl border border-white/[0.06] overflow-hidden">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#141414] text-white/25 font-mono text-[10px] tracking-widest border-b border-white/[0.06]">
                <tr>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3">Card</th>
                  <th className="px-5 py-3">Taps</th>
                  <th className="px-5 py-3">Live profile</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {users
                  .filter(u => {
                    const q = search.toLowerCase();
                    return u.full_name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q);
                  })
                  .map((u, i) => (
                    <tr key={i} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-5 py-4 text-white/80">{u.full_name || '—'}</td>
                      <td className="px-5 py-4 text-white/50 font-mono text-[11px]">{u.email}</td>
                      <td className="px-5 py-4 font-mono text-white/60">{u.card_code}</td>
                      <td className="px-5 py-4 text-white/40 font-mono">{u.tap_count || 0}</td>
                      <td className="px-5 py-4">
                        {u.slug ? (
                          <a href={`/p/${u.slug}`} target="_blank" rel="noopener noreferrer"
                            className="text-white/35 hover:text-white transition-colors border-b border-white/15 pb-px text-[11px]">
                            /p/{u.slug}
                          </a>
                        ) : <span className="text-white/20">—</span>}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button onClick={() => openDeleteUser(u.card)}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-red-950/40 text-red-400/80 hover:bg-red-950/70 border border-red-900/30 transition-colors">
                          Delete user
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Activation audit */}
        {tab === 'activations' && (
          <div className="rounded-2xl border border-white/[0.06] overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#141414] text-white/25 font-mono text-[10px] tracking-widest border-b border-white/[0.06]">
                <tr>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Card</th>
                  <th className="px-5 py-3">Applicant</th>
                  <th className="px-5 py-3">Handle</th>
                  <th className="px-5 py-3 text-right">Timeline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {activations
                  .filter(a => {
                    const q = search.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      a.email.toLowerCase().includes(q) ||
                      a.full_name.toLowerCase().includes(q) ||
                      a.slug.toLowerCase().includes(q) ||
                      a.status.toLowerCase().includes(q) ||
                      (a.hardware_cards?.card_code || '').toLowerCase().includes(q)
                    );
                  })
                  .map(a => (
                    <tr key={a.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-mono ${
                          a.status === 'COMPLETED' ? 'bg-emerald-950/40 text-emerald-400 border border-emerald-800/40' :
                          a.status === 'EMAIL_VERIFIED' ? 'bg-amber-950/40 text-amber-300 border border-amber-800/40' :
                          a.status === 'PENDING_EMAIL' ? 'bg-white/10 text-white/80 border border-white/15' :
                          'bg-white/[0.03] text-white/35 border border-white/[0.06]'
                        }`}>
                          {a.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-5 py-4 font-mono font-bold text-white">
                        {a.hardware_cards?.card_code || '—'}
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-white/80 font-medium">{a.full_name}</div>
                        <div className="text-white/35 text-[11px]">{a.email}</div>
                      </td>
                      <td className="px-5 py-4 font-mono text-white/50">
                        /{a.slug} <span className="text-white/25 text-[10px]">({a.profile_type})</span>
                      </td>
                      <td className="px-5 py-4 text-right text-white/35 font-mono text-[11px] space-y-0.5">
                        <div>Started: {new Date(a.created_at).toLocaleString()}</div>
                        {a.verified_at && <div className="text-amber-300/70">Verified: {new Date(a.verified_at).toLocaleString()}</div>}
                        {a.completed_at && <div className="text-emerald-400/80">Done: {new Date(a.completed_at).toLocaleString()}</div>}
                      </td>
                    </tr>
                  ))}
                {activations.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-white/20 font-mono text-[11px]">
                      No activation attempts recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Activity log */}
        {tab === 'activity' && (
          <div className="rounded-2xl border border-white/[0.06] overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#141414] text-white/25 font-mono text-[10px] tracking-widest border-b border-white/[0.06]">
                <tr>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Card</th>
                  <th className="px-5 py-3">Detail</th>
                  <th className="px-5 py-3 text-right">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {actions.length > 0 ? actions.map(a => (
                  <tr key={a.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono ${
                        a.action === 'DISABLE_CARD'  ? 'bg-red-950/30 text-red-400/70 border border-red-900/30' :
                        a.action === 'DELETE_USER'   ? 'bg-red-950/30 text-red-400/70 border border-red-900/30' :
                        a.action === 'RELEASE_CARD'  ? 'bg-amber-950/30 text-amber-400/70 border border-amber-900/30' :
                        a.action === 'ENABLE_CARD'   ? 'bg-white/5 text-white/70 border border-white/10' :
                        'bg-white/[0.03] text-white/40 border border-white/[0.06]'
                      }`}>
                        {a.action.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-4 font-mono font-bold text-white">{a.card_code || '—'}</td>
                    <td className="px-5 py-4 text-white/40">{a.detail || '—'}</td>
                    <td className="px-5 py-4 text-right text-white/30 font-mono text-[11px]">
                      {new Date(a.created_at).toLocaleString()}
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={4} className="px-5 py-10 text-center text-white/20 font-mono text-[11px]">
                      No admin actions logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

      </div>
    </main>
  );
}
