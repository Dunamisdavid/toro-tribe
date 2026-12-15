'use client';
import { useCallback, useEffect, useState } from 'react';
import { Lock, Search, Shield, Users, WalletIcon } from '@/components/icons';
import { Avatar, cssVars } from '@/components/ui';
import { api } from '@/lib/api';
import { sfx } from '@/lib/fx';
import type { AdminOverview } from '@/lib/server/admin';
import { useStore } from '@/lib/store';

type Row = AdminOverview['members'][number];
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'never');

export default function AdminPage() {
  const { S, ready, toast, openModal, connectModal } = useStore();
  const w = S.wallet;
  const [q, setQ] = useState('');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async (term: string) => {
    try { setData(await api<AdminOverview>(`/admin/members?q=${encodeURIComponent(term)}`)); }
    catch (e) { toast({ msg: (e as Error).message, type: 'danger', icon: <Lock s={14} /> }); }
  }, [toast]);

  // search as you type (short pause so we don't call the server on every key)
  useEffect(() => {
    if (!w.connected || !w.admin) return;
    const t = setTimeout(() => void load(q), 250);
    return () => clearTimeout(t);
  }, [q, w.connected, w.admin, load]);

  const change = (m: Row, role: 'ADMIN' | 'MEMBER') => {
    openModal({
      title: role === 'ADMIN' ? `Make ${m.name} an admin?` : `Remove ${m.name} as admin?`,
      sub: role === 'ADMIN'
        ? 'Admins can review Incubator and Ambassador applications, verify activities (which pays Toro$) and change roles.'
        : 'They become a regular member again.',
      okLabel: role === 'ADMIN' ? 'Make admin' : 'Remove admin',
      danger: role === 'MEMBER',
      onOk: () => {
        setBusy(m.id);
        void api<{ changed: boolean }>('/admin/role', { body: { userId: m.id, role } })
          .then(() => { sfx('tick'); toast({ msg: role === 'ADMIN' ? `${m.name} is now an admin` : `${m.name} is no longer an admin`, type: 'success', icon: <Shield s={14} /> }); return load(q); })
          .catch((e) => { sfx('err'); toast({ msg: (e as Error).message, type: 'danger', icon: <Lock s={14} /> }); })
          .finally(() => setBusy(null));
      },
    });
  };

  const head = (
    <div className="page-head">
      <div className="kicker" style={cssVars({ '--acc': 'var(--gold)' })}>Admin</div>
      <h1>Roles &amp; access</h1>
      <p className="sub">Choose who can review applications, verify activities and manage roles.</p>
    </div>
  );

  if (!ready) return <div className="wrap">{head}<div className="card empty"><div className="big">⏳</div>Loading…</div></div>;
  if (!w.connected) return (
    <div className="wrap">{head}
      <div className="card empty"><div className="big">🔐</div>Sign in with an admin wallet to continue.
        <div style={{ marginTop: 12 }}><button className="btn btn-net btn-sm" onClick={() => connectModal()}><WalletIcon s={14} /> Connect Wallet</button></div>
      </div>
    </div>
  );
  if (!w.admin) return <div className="wrap">{head}<div className="card empty"><div className="big">🛡️</div>Only Toro Tribe admins can open this page.</div></div>;

  return (
    <div className="wrap">
      {head}

      <div className="card toolbar rv">
        <div className="tb-row">
          <div className="searchwrap"><Search s={16} /><input className="input" type="text" placeholder="Search name, handle or wallet address…" value={q} autoComplete="off" aria-label="Search members" onChange={(e) => setQ(e.target.value)} /></div>
          {data && <span className="bcount mono">{data.admins} admin{data.admins === 1 ? '' : 's'} · {Math.min(data.members.length, data.total)} of {data.total} shown</span>}
        </div>
      </div>

      <div className="card panel rv" style={cssVars({ '--d': 1 })}>
        <h3><Users s={16} /> Members</h3>
        {!data ? <p className="dim" style={{ fontSize: 12.5 }}>Loading members…</p>
          : !data.members.length ? <p className="dim" style={{ fontSize: 12.5 }}>No members match.</p>
          : data.members.map((m) => (
            <div key={m.id} className="act-row">
              <Avatar name={m.name} hue={m.role === 'ADMIN' ? '#C68642' : '#1A4314'} size={32} />
              <div className="t">
                {m.name}{m.you && <span style={{ color: 'var(--gold)', fontSize: 10, fontWeight: 800 }}> YOU</span>}
                {m.role === 'ADMIN' && <span style={{ color: 'var(--gold)', fontSize: 10, fontWeight: 800, marginLeft: 6 }}><Shield s={10} /> ADMIN</span>}
                <small>{m.handle} · <span className="mono" title={m.wallet}>{short(m.wallet)}</span> · Integrity {m.integrity} · last sign-in {when(m.lastSignInAt)}</small>
              </div>
              {m.role === 'ADMIN' ? (
                m.locked ? <span className="dim" style={{ fontSize: 11 }} title="Set in the ADMIN_WALLETS setting"><Lock s={11} /> Set in settings</span>
                  : m.you ? <span className="dim" style={{ fontSize: 11 }}>You</span>
                  : <button className="btn btn-ghost btn-sm" disabled={busy === m.id || data.admins <= 1} onClick={() => change(m, 'MEMBER')}>Remove admin</button>
              ) : (
                <button className="btn btn-gold btn-sm" disabled={busy === m.id} onClick={() => change(m, 'ADMIN')}>Make admin</button>
              )}
            </div>
          ))}
      </div>

      <div className="card panel rv" style={cssVars({ '--d': 2, marginTop: 18 })}>
        <h3><Shield s={16} /> Role changes</h3>
        {!data?.log.length ? <p className="dim" style={{ fontSize: 12.5 }}>No role changes yet.</p>
          : data.log.map((l) => (
            <div key={l.id} className="act-row">
              <span className="ic" style={{ color: l.to === 'ADMIN' ? 'var(--gold)' : 'var(--dim)' }}><Shield s={15} /></span>
              <div className="t">{l.member}: {l.from === 'ADMIN' ? 'Admin' : 'Member'} → {l.to === 'ADMIN' ? 'Admin' : 'Member'}<small>by {l.by} · {when(l.at)}</small></div>
            </div>
          ))}
      </div>
      <div style={{ height: 30 }} />
    </div>
  );
}