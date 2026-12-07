'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { BountyCard } from '@/components/BountyCard';
import { Arrow, Check, Coin, Edit, Lock, Shield, Trash } from '@/components/icons';
import { PTag, cssVars } from '@/components/ui';
import { CATS, P } from '@/lib/data';
import { burst, sfx } from '@/lib/fx';
import { useStore } from '@/lib/store';
import type { Bounty, Category, ProjectId } from '@/lib/types';
import { ago, clamp, fmt, now, uid } from '@/lib/utils';

interface Draft { title: string; desc: string; project: ProjectId; cat: Category; reward: number; minInt: number; editId: string | null }
const blank = (): Draft => ({ title: '', desc: '', project: 'connectworld', cat: 'Content', reward: 100, minInt: 0, editId: null });

const checksFor = (p: Draft) => ({ title: p.title.trim().length >= 8, desc: p.desc.trim().length >= 30, reward: p.reward >= 10 });
const CHECKS: [keyof ReturnType<typeof checksFor>, string][] = [
  ['title', 'Title is specific (8+ characters)'],
  ['desc', 'Terms describe done + proof (30+ characters)'],
  ['reward', 'Reward set (min 10 Toro$)'],
];
const minIntLabel = (n: number) => (n === 0 ? 'Open to all — fastest claims' : `${n}+ — ${n >= 70 ? 'veterans only' : n >= 50 ? 'trusted Aspirers' : 'rising members'}`);
const STATUS_LINE: Record<Bounty['status'], (b: Bounty) => string> = {
  open: () => 'Waiting for Aspirers — escrow locked',
  claimed: (b) => `${b.claimer} is working — delivery expected shortly`,
  review: () => 'Delivery ready — review & pay',
  cancelled: () => 'Cancelled — escrow refunded',
  done: () => 'Completed & paid',
};

export default function PostPage() {
  const { S, update, toast, requireWallet, openDrawer, cancelBounty } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const editParam = params.get('edit');
  const submitBtn = useRef<HTMLButtonElement>(null);

  // Load the bounty being edited (only your own, still-open bounties can be edited)
  const draftFor = (id: string | null): Draft => {
    const b = id ? S.bounties.find((x) => x.id === id) : undefined;
    return b && b.mine && b.status === 'open'
      ? { title: b.title, desc: b.desc, project: b.project, cat: b.cat, reward: b.reward, minInt: b.minInt, editId: b.id }
      : blank();
  };
  const [p, setP] = useState<Draft>(() => draftFor(editParam));
  const [loadedFor, setLoadedFor] = useState(editParam);
  if (loadedFor !== editParam) { setLoadedFor(editParam); setP(draftFor(editParam)); } // ?edit= changed while on the page
  const [success, setSuccess] = useState<{ id: string; reward: number } | null>(null);
  const set = (patch: Partial<Draft>) => setP((d) => ({ ...d, ...patch }));

  const w = S.wallet, ch = checksFor(p);
  const old = p.editId ? S.bounties.find((b) => b.id === p.editId) : undefined;
  const delta = old ? p.reward - old.reward : p.reward;
  const canPay = !w.connected || delta <= w.balance;
  const ready = ch.title && ch.desc && ch.reward && canPay;
  const mine = S.bounties.filter((b) => b.mine).slice().reverse();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ch.title || !ch.desc || !ch.reward) {
      sfx('err');
      toast({ msg: 'Rule 1: make the terms clear — complete the checklist first.', type: 'info', icon: <Shield s={14} /> });
      return;
    }
    requireWallet(() => {
      if (delta > S.wallet.balance) {
        sfx('err');
        toast({ msg: `Not enough Toro$ — you need ${fmt(delta - S.wallet.balance)} more. Earn on the board first.`, type: 'info', icon: <Coin s={15} /> });
        return;
      }
      const terms = [p.desc.trim().split('.')[0] + '.', 'Submit a proof link plus a short delivery note.', 'Builder reviews within 48h — payment releases automatically on approval.'];
      if (old) {
        update((s) => {
          s.wallet.balance -= delta;
          Object.assign(s.bounties.find((b) => b.id === old.id)!, { title: p.title.trim(), desc: p.desc.trim(), project: p.project, cat: p.cat, reward: p.reward, minInt: p.minInt, terms });
        });
        sfx('chord');
        toast({ msg: `Bounty updated · escrow ${delta >= 0 ? '+' + fmt(delta) : '−' + fmt(-delta)} Toro$${delta < 0 ? ' refunded to you' : ''}`, type: 'success' });
        setSuccess({ id: old.id, reward: p.reward });
      } else {
        const b: Bounty = {
          id: uid(), title: p.title.trim(), desc: p.desc.trim(), project: p.project, cat: p.cat, reward: p.reward, minInt: p.minInt,
          builder: { name: S.wallet.name, integrity: S.wallet.integrity }, status: 'open', claimer: null, delivery: null, dueAt: null,
          mine: true, createdAt: now(), review: null, terms, simClaimAt: now() + 9000, simDeliverAt: null,
        };
        update((s) => { s.wallet.balance -= delta; s.bounties.unshift(b); });
        sfx('chord');
        burst(submitBtn.current);
        setSuccess({ id: b.id, reward: b.reward });
        toast({ msg: <><b>{fmt(b.reward)} Toro$</b> locked in ToroTeams escrow — bounty live</>, type: 'success', icon: <Lock s={15} />, dur: 6000 });
      }
      setP(blank());
      if (editParam) router.replace('/post');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const cancelEdit = () => { setP(blank()); router.replace('/post'); };

  // What Aspirers will see on the board
  const preview: Bounty = {
    id: 'preview', title: p.title || 'Your bounty title appears here', desc: p.desc, project: p.project, cat: p.cat, reward: p.reward, minInt: p.minInt,
    builder: { name: w.connected ? w.name : 'You', integrity: w.integrity }, status: 'open', claimer: null, delivery: null, dueAt: null,
    mine: false, createdAt: now(), review: null, terms: [], simClaimAt: null, simDeliverAt: null,
  };

  const submitLabel = !w.connected ? 'Connect wallet to lock' : !canPay ? 'Not enough Toro$' : p.editId ? 'Update escrow & terms' : `Lock ${fmt(p.reward)} Toro$ in escrow`;

  return (
    <div className="wrap">
      <div className="page-head">
        <div className="kicker">Post a Bounty · for Builders &amp; Fulfillers</div>
        <h1>Mobilize the <span className="grad-net">community.</span></h1>
        <p className="sub">Find talent that is invested in the ToroNet ecosystem. Set clear terms, lock the reward in escrow, and let Integrity filter for trust.</p>
      </div>

      {success && (
        <div className="success-panel">
          <span className="ic"><Check s={20} /></span>
          <div style={{ flex: 1, minWidth: 220 }}>
            <b style={{ fontSize: 16 }}>Bounty live on the board.</b>
            <p className="mut" style={{ fontSize: 13 }}>{fmt(success.reward)} Toro$ locked in ToroTeams escrow. Trusted Aspirers are being notified — a claim usually lands within a day.</p>
          </div>
          <Link className="btn btn-ghost btn-sm" href="/bounties">View board</Link>
          <button className="btn btn-net btn-sm" onClick={() => openDrawer({ type: 'bounty', id: success.id })}>Track it</button>
        </div>
      )}

      <div className="post-grid">
        <form className="card formcard rv" id="postForm" onSubmit={submit} noValidate>
          <div className="rule"><Shield s={14} /> Rule 1: The terms are always clear. {p.editId && <span className="dim" style={{ marginLeft: 'auto', fontWeight: 600 }}>Editing your bounty</span>}</div>

          <div className="field">
            <label htmlFor="pTitle">What needs to be done? *</label>
            <input className="input" id="pTitle" maxLength={90} placeholder='e.g. "Write a blog post" · "Onboard 5 merchants"' value={p.title} onChange={(e) => set({ title: e.target.value })} />
            <div className="hint"><span className="mono">{p.title.length}</span>/90 · a clear title gets claimed faster</div>
          </div>

          <div className="field">
            <label htmlFor="pDesc">The terms — scope, proof, deadline *</label>
            <textarea className="input" id="pDesc" rows={4} maxLength={600} placeholder="What exactly does done look like? What proof should the Aspirer submit? Any deadline?" value={p.desc} onChange={(e) => set({ desc: e.target.value })} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }} className="af-grid">
            <div className="field">
              <label htmlFor="pProject">Who is this for? *</label>
              <select className="input" id="pProject" value={p.project} onChange={(e) => set({ project: e.target.value as ProjectId })}>
                {(Object.entries(P) as [ProjectId, (typeof P)[ProjectId]][]).map(([k, v]) => <option key={k} value={k}>{v.name} · {v.tag}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pCat">Work category</label>
              <select className="input" id="pCat" value={p.cat} onChange={(e) => set({ cat: e.target.value as Category })}>
                {CATS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="pReward">What is the reward? (Toro$) *</label>
            <div className="stepper">
              <button type="button" aria-label="Less reward" onClick={() => set({ reward: clamp(p.reward - 25, 10, 5000) })}>−</button>
              <input type="number" id="pReward" min={10} max={5000} step={5} value={p.reward} onChange={(e) => set({ reward: clamp(parseFloat(e.target.value) || 0, 0, 5000) })} />
              <button type="button" aria-label="More reward" onClick={() => set({ reward: clamp(p.reward + 25, 10, 5000) })}>＋</button>
              <span className="unit">Toro$</span>
            </div>
            <div className="quickchips">
              {[50, 100, 150, 500].map((v) => <button key={v} type="button" className={`chip ${p.reward === v ? 'on' : ''}`} onClick={() => set({ reward: v })}>{v}</button>)}
            </div>
          </div>

          <div className="field">
            <label htmlFor="pMinInt">Require minimum Integrity Score</label>
            <input type="range" id="pMinInt" min={0} max={90} step={5} value={p.minInt} onChange={(e) => set({ minInt: +e.target.value })} />
            <div className="hint" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--gold)', fontWeight: 700 }}>{minIntLabel(p.minInt)}</span><span>0 → 90</span>
            </div>
          </div>

          <div className="checks">
            {CHECKS.map(([k, l]) => <div key={k} className={`check ${ch[k] ? 'ok' : ''}`}><span className="c">{ch[k] && <Check s={10} />}</span>{l}</div>)}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button ref={submitBtn} className={`btn btn-gold btn-lg ${ready && w.connected ? '' : 'soft-disabled'}`} type="submit" id="pSubmit"><Lock s={15} /> {submitLabel}</button>
            {p.editId && <button className="btn btn-ghost" type="button" onClick={cancelEdit}>Cancel edit</button>}
          </div>
          {!canPay && w.connected && (
            <div className="enote bad" style={{ marginTop: 12 }}>You need {fmt(delta - w.balance)} more Toro$. <Link href="/bounties" style={{ fontWeight: 800, textDecoration: 'underline' }}>Earn on the board →</Link> or lower the reward.</div>
          )}
        </form>

        <div className="preview-sticky">
          <div className="dim rv" style={{ ...cssVars({ '--d': 1 }), fontSize: 10.5, fontWeight: 800, letterSpacing: '.16em', marginBottom: 9 }}>LIVE PREVIEW — HOW ASPIRERS SEE IT</div>
          {/* preview only: clicks disabled */}
          <div style={{ pointerEvents: 'none' }} aria-hidden="true"><BountyCard b={preview} /></div>
          <div className="card escrow rv" style={cssVars({ '--d': 2 })}>
            <h4><Lock s={12} /> Escrow summary</h4>
            <div className="erow"><span className="k">Reward{p.editId ? ' (new)' : ''}</span><span className="v" style={{ color: 'var(--gold)' }}>{fmt(p.reward)} T$</span></div>
            {old && <div className="erow"><span className="k">Already locked</span><span className="v">−{fmt(old.reward)} T$</span></div>}
            <div className="erow"><span className="k">Protocol fee</span><span className="v" style={{ color: 'var(--grn)' }}>0 · gasless</span></div>
            <div className="erow"><span className="k"><b>{p.editId ? (delta >= 0 ? 'Additional lock' : 'Refund to you') : 'Total lock'}</b></span><span className="v" style={{ color: 'var(--gold)', fontSize: 15 }}>{fmt(Math.abs(delta))} T$</span></div>
            <div className="erow"><span className="k">Your balance</span><span className="v">{w.connected ? fmt(w.balance) + ' T$' : '—'}</span></div>
            <div className="erow"><span className="k">After lock</span><span className="v" style={{ color: canPay ? 'var(--grn)' : 'var(--bad)' }}>{w.connected ? fmt(w.balance - delta) + ' T$' : '—'}</span></div>
            <div className="enote"><Shield s={12} /> Toro$ sits in ToroTeams escrow until you approve the delivery. Cancel an unclaimed bounty anytime for a full refund.</div>
          </div>
        </div>
      </div>

      {mine.length > 0 && (
        <div className="myposts">
          <div className="sect-head rv"><div><div className="kicker" style={cssVars({ '--acc': 'var(--mag)' })}>Builder desk</div><h2 style={{ fontSize: 21 }}>Your posted bounties</h2></div></div>
          {mine.map((b, i) => (
            <div key={b.id} className="card mpost rv" style={cssVars({ '--d': i })}>
              <PTag project={b.project} />
              <div className="t"><b>{b.title}</b><small>{STATUS_LINE[b.status](b)} · {ago(b.createdAt)}</small></div>
              <span className="tcoin"><Coin s={14} /> {fmt(b.reward)}</span>
              <span className={`status st-${b.status}`}>{b.status === 'review' ? 'Review due' : b.status}</span>
              {b.status === 'review' && <button className="btn btn-grow btn-sm" onClick={() => openDrawer({ type: 'bounty', id: b.id })}>Review delivery</button>}
              {b.status === 'open' && (<>
                <button className="ibtn" title="Edit" onClick={() => router.push('/post?edit=' + b.id)}><Edit s={14} /></button>
                <button className="ibtn" title="Cancel & refund" style={{ color: 'var(--bad)' }} onClick={() => cancelBounty(b.id)}><Trash s={14} /></button>
              </>)}
              {(b.status === 'done' || b.status === 'cancelled') && <button className="ibtn" title="Details" onClick={() => openDrawer({ type: 'bounty', id: b.id })}><Arrow s={14} /></button>}
            </div>
          ))}
        </div>
      )}
      <div style={{ height: 30 }} />
    </div>
  );
}