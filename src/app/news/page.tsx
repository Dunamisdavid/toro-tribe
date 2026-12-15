'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Arrow, Spark } from '@/components/icons';
import { PTag, cssVars } from '@/components/ui';
import { NEWS, P } from '@/lib/data';
import { sfx } from '@/lib/fx';
import { useStore } from '@/lib/store';
import type { ProjectId } from '@/lib/types';

/* Project filter survives leaving and coming back, like the prototype. */
let remembered: ProjectId | 'all' = 'all';

export default function NewsPage() {
  const { S, toast, subscribe: join } = useStore();
  const [busy, setBusy] = useState(false);
  const [proj, setProjState] = useState(remembered);
  const setProj = (p: ProjectId | 'all') => setProjState(() => (remembered = p));

  const list = proj === 'all' ? NEWS : NEWS.filter((n) => n.project === proj);
  const [feat, ...rest] = list;

  const subscribe = (e: FormEvent) => {
  e.preventDefault();
  const email = (e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('#newsEmail')!.value.trim();
  if (busy) return;
  setBusy(true);
  void join(email).then((ok) => {
    setBusy(false);
    if (!ok) return;
    sfx('connect');
    toast({ msg: 'Subscribed to The Weekly Aspiration 💌', type: 'success' });
  });
};

  return (
    <div className="wrap">
      <div className="page-head">
        <div className="kicker" style={cssVars({ '--acc': 'var(--blue)' })}>What&apos;s New · ecosystem news</div>
        <h1>What&apos;s new in <span className="grad-net">ToroNet.</span></h1>
        <p className="sub">Stay updated on the latest bounties, project launches, and upgrades.</p>
      </div>

      <div className="rv" style={{ marginBottom: 18, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className={`chip ${proj === 'all' ? 'on' : ''}`} onClick={() => setProj('all')}>All projects</button>
        {(Object.entries(P) as [ProjectId, (typeof P)[ProjectId]][]).map(([k, p]) => (
          <button key={k} className={`chip ${proj === k ? 'on' : ''}`} onClick={() => setProj(k)}
            style={proj === k ? { borderColor: p.hue, color: p.hue, background: `color-mix(in srgb,${p.hue} 12%,transparent)` } : undefined}>
            <i style={{ width: 6, height: 6, borderRadius: '50%', background: p.hue, display: 'inline-block' }} />{p.name}
          </button>
        ))}
      </div>

      <div>
        {feat && (
          <Link className="card featured rv" style={cssVars({ '--ph': P[feat.project].hue })} href={`/news/${feat.id}`}>
            <div className="feat-band" />
            <div className="feat-body">
              <div className="nmeta"><PTag project={feat.project} /><span>{feat.author}</span><span>{feat.date}</span><span>{feat.mins} min read</span>{!S.newsRead[feat.id] && <span className="readdot" />}</div>
              <h3>{feat.title}</h3>
              <p>{feat.dek}</p>
            </div>
          </Link>
        )}
        {rest.map((n, i) => (
          <Link key={n.id} className="card nrow rv" style={cssVars({ '--ph': P[n.project].hue, '--d': i })} href={`/news/${n.id}`}>
            <div className="body">
              <div className="nmeta"><PTag project={n.project} /><span>{n.author}</span><span>{n.date}</span><span>{n.mins} min</span>{!S.newsRead[n.id] && <span className="readdot" />}</div>
              <h4>{n.title}</h4>
              <p>{n.dek}</p>
            </div>
            <span className="arr"><Arrow s={16} /></span>
          </Link>
        ))}
        {!list.length && <div className="empty"><div className="big">📰</div>No updates for this project yet.</div>}
      </div>

      <div className="card newsletter rv">
        <span style={{ color: 'var(--gold)' }}><Spark s={22} /></span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <b style={{ fontSize: 15 }}>The Weekly Aspiration</b>
          <p className="dim" style={{ fontSize: 12.5 }}>New bounties, launches and cohort dates — one warm email, every Friday.</p>
        </div>
        {S.subscribed ? <span className="status st-done">Subscribed ✓</span> : (
          <form onSubmit={subscribe}>
            <input className="input" type="email" id="newsEmail" required placeholder="you@aspiration.africa" aria-label="Email" />
            <button className="btn btn-gold" type="submit" disabled={busy}>{busy ? 'Subscribing…' : 'Subscribe'}</button>
          </form>
        )}
      </div>
      <div style={{ height: 30 }} />
    </div>
  );
}