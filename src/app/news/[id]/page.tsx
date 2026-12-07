'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Fragment, useEffect } from 'react';
import { Arrow, Target } from '@/components/icons';
import { PTag, cssVars } from '@/components/ui';
import { NEWS, P } from '@/lib/data';
import { useStore } from '@/lib/store';

/* Back-arrow icon (only used here) */
const ChevL = ({ s = 13 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m14.5 5.5-6.5 6.5 6.5 6.5" /></svg>
);

export default function ArticlePage() {
  const { id } = useParams<{ id: string }>();
  const { S, update } = useStore();
  const n = NEWS.find((x) => x.id === id);

  // mark as read
  useEffect(() => {
    if (n && !S.newsRead[n.id]) update((s) => { s.newsRead[n.id] = true; });
  }, [n, S.newsRead, update]);

  if (!n)
    return (
      <div className="wrap page-head">
        <h1>Update not found</h1>
        <Link className="btn btn-ghost" href="/news" style={{ marginTop: 16 }}><ChevL /> All updates</Link>
      </div>
    );

  const p = P[n.project];
  const mid = Math.floor(n.body.length / 2);

  return (
    <div className="wrap">
      <div className="article">
        <div className="page-head" style={{ paddingBottom: 0 }}>
          <Link className="backlink" href="/news"><ChevL /> What&apos;s New</Link>
          <div className="nmeta" style={{ marginTop: 18 }}><PTag project={n.project} /><span>{n.author}</span><span>{n.date}</span><span>{n.mins} min read</span></div>
          <h1>{n.title}</h1>
          <p className="sub" style={{ marginTop: 0 }}>{n.dek}</p>
        </div>
        <div className="art-band rv in" style={cssVars({ '--ph': p.hue })} />
        <div className="art-body" style={cssVars({ '--ph': p.hue })}>
          {n.body.map((par, i) => i === mid ? (
            <Fragment key={i}><blockquote className="pull">“{n.quote}”</blockquote><p>{par}</p></Fragment>
          ) : <p key={i}>{par}</p>)}
        </div>
        <div className="card art-cta rv" style={cssVars({ '--ph': p.hue })}>
          <span style={{ color: p.hue }}><Target s={22} /></span>
          <div style={{ flex: 1, minWidth: 200 }}>
            <b>Act on this news.</b>
            <p className="mut" style={{ fontSize: 12.5 }}>{p.name} bounties are live on the task board right now.</p>
          </div>
          <Link className="btn btn-gold btn-sm" href={`/bounties?project=${n.project}`}>Explore {p.name} bounties <Arrow s={12} /></Link>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
          <Link className="btn btn-ghost btn-sm" href="/news"><ChevL s={12} /> All updates</Link>
          {NEWS.filter((x) => x.id !== n.id).slice(0, 2).map((x) => (
            <Link key={x.id} className="btn btn-ghost btn-sm" href={`/news/${x.id}`}>{x.title.slice(0, 38)}…</Link>
          ))}
        </div>
        <div style={{ height: 30 }} />
      </div>
    </div>
  );
}