'use client';
import { useState } from 'react';
import { Clock, Flag, Search, Shield, Star, WalletIcon } from '@/components/icons';
import { Avatar, PTag, TierBadge, cssVars } from '@/components/ui';
import { P } from '@/lib/data';
import { useStore } from '@/lib/store';
import type { Member, ProjectId, TierId } from '@/lib/types';
import { fmt } from '@/lib/utils';

type Who = 'all' | 'amb' | 'asp';
/* Filters survive leaving and coming back, like the prototype. */
let remembered: { q: string; who: Who; project: ProjectId | 'all' } = { q: '', who: 'all', project: 'all' };

function Row({ m, rank }: { m: Member; rank: number }) {
  return (
    <div className={`lb-row ${m.you ? 'you' : ''}`}>
      <span className="rank">#{rank}</span>
      <Avatar name={m.name} hue={P[m.project].hue} size={36} />
      <div className="who">
        <b>{m.name}{m.you && <> <span style={{ color: 'var(--gold)', fontSize: 10 }}>YOU</span></>}</b>
        <small>{m.handle} · {m.region}</small>
      </div>
      <PTag project={m.project} />
      <span className="earned">{fmt(m.earned)} T$</span>
      <div className="iscore"><div className="bar"><i style={{ width: `${m.integrity}%` }} /></div><b>{m.integrity}</b></div>
      <TierBadge tier={m.tier} />
    </div>
  );
}

export default function IntegrityPage() {
  const { S, boardRows, myRank, openDrawer, ready } = useStore();
  const [f, setF] = useState(remembered);
  const set = (patch: Partial<typeof f>) => setF((x) => (remembered = { ...x, ...patch }));
  const w = S.wallet;

  const all = boardRows();
  let rows = all;
  if (f.who === 'amb') rows = rows.filter((r) => r.tier);
  if (f.who === 'asp') rows = rows.filter((r) => !r.tier);
  if (f.project !== 'all') rows = rows.filter((r) => r.project === f.project);
  const q = f.q.toLowerCase().trim();
  if (q) rows = rows.filter((r) => `${r.name} ${r.handle} ${r.region} ${P[r.project].name}`.toLowerCase().includes(q));
  const shown = rows.slice(0, 50);
  const youOut = rows.find((r) => r.you) && !shown.find((r) => r.you) ? rows.find((r) => r.you)! : null;

  // podium: #2 · #1 · #3
  const top = all.slice(0, 3);
  const podium = [top[1], top[0], top[2]];
  // label under each podium card, by position: #2 Champion · #1 Regional Ambassador · #3 Aspirer
  const PODIUM_TIER: (TierId | null)[] = ['champion', 'regional', null];

  return (
    <div className="wrap">
      <div className="page-head">
        <div className="kicker" style={cssVars({ '--acc': 'var(--mint)' })}>Integrity Board</div>
        <h1>Integrity is earned, <span className="grad-grow">not bought.</span></h1>
        <p className="sub">These are the Aspirers and Ambassadors closing the gap, one task at a time.</p>
      </div>

      <div className="card lb-expl rv">
        <div>
          <h3><Shield s={16} /> What is the Integrity Score?</h3>
          <p>Your Integrity Score rises when you complete bounties on time and get positive reviews from Builders. A high Integrity Score unlocks higher-paying bounties and Ambassador status.</p>
          <div className="lb-inputs">
            <span className="m"><Clock s={11} /> On-time delivery</span>
            <span className="m"><Star s={11} /> Positive Builder reviews</span>
            <span className="m"><WalletIcon s={11} /> Wallet identity verification</span>
          </div>
        </div>
        {w.connected ? (
          <div style={{ textAlign: 'center', minWidth: 150 }}>
            <div className="dim" style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.14em' }}>YOUR SCORE</div>
            <div style={{ fontFamily: 'var(--disp)', fontWeight: 800, fontSize: 44, color: 'var(--mint)' }}>{w.integrity}</div>
            <div className="mono dim" style={{ fontSize: 12 }}>rank #{myRank()} · {fmt(w.earned)} T$ earned</div>
          </div>
        ) : (
          <button className="btn btn-grow" onClick={() => openDrawer({ type: 'wallet' })}><WalletIcon s={14} /> Join the board</button>
        )}
      </div>

      <div className="podium">
        {podium.map((m, i) => m && (
          <div key={m.id} className={`card pod rv ${i === 1 ? 'first' : ''}`} style={cssVars({ '--d': i })}>
            {i === 1 ? <div className="crown">👑 #1</div> : <div className="crown" style={{ color: 'var(--dim)' }}>#{i === 0 ? 2 : 3}</div>}
            <Avatar name={m.name} hue={P[m.project].hue} size={i === 1 ? 58 : 46} />
            <div className="nm">{m.name}{m.you ? ' (you)' : ''}</div>
            <div className="hd">{m.handle} · {m.region}</div>
            <div style={{ marginBottom: 8 }}><PTag project={m.project} /></div>
            <div className="sc">{m.integrity}</div>
            <div className="er">{fmt(m.earned)} Toro$ earned</div>
            <div style={{ marginTop: 8 }}><TierBadge tier={PODIUM_TIER[i]} /></div>
          </div>
        ))}
      </div>

      <div className="card toolbar rv" style={cssVars({ '--d': 1 })}>
        <div className="tb-row">
          <div className="searchwrap"><Search s={16} /><input className="input" id="lbq" type="text" placeholder="Search members, handles, cities…" value={f.q} autoComplete="off" aria-label="Search members" onChange={(e) => set({ q: e.target.value })} /></div>
          <button className={`chip ${f.who === 'all' ? 'on' : ''}`} onClick={() => set({ who: 'all' })}>All members</button>
          <button className={`chip ${f.who === 'amb' ? 'on' : ''}`} onClick={() => set({ who: 'amb' })}><Flag s={12} /> Ambassadors</button>
          <button className={`chip ${f.who === 'asp' ? 'on' : ''}`} onClick={() => set({ who: 'asp' })}>Aspirers</button>
          <select className="input select-sm" id="lbProject" aria-label="Project" value={f.project} onChange={(e) => set({ project: e.target.value as ProjectId | 'all' })}>
            <option value="all">All projects</option>
            {(Object.entries(P) as [ProjectId, (typeof P)[ProjectId]][]).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}
          </select>
          <span className="bcount mono">{Math.min(rows.length, 50)} of {all.length} ranked</span>
        </div>
      </div>

      <div className="card lb-table rv" style={cssVars({ '--d': 2 })}>
        {!ready ? (
          <div className="empty" style={{ border: 'none' }}><div className="big">⏳</div>Loading the board…</div>
        ) : shown.length ? (<>
          {shown.map((m) => <Row key={m.id} m={m} rank={rows.indexOf(m) + 1} />)}
          {youOut && (<>
            <div className="dim" style={{ textAlign: 'center', padding: 8, fontSize: 11 }}>· · ·</div>
            <Row m={youOut} rank={rows.indexOf(youOut) + 1} />
          </>)}
        </>) : (
          <div className="empty" style={{ border: 'none' }}><div className="big">🛡️</div>No members match.</div>
        )}
      </div>
      <div style={{ height: 30 }} />
    </div>
  );
}