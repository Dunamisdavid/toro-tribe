'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Arrow, Book, Bull, Check, Clock, Coin, Flag, Globe, Rocket, Shield, Spark, Users, WalletIcon, X } from '@/components/icons';
import { Avatar, TierBadge, cssVars } from '@/components/ui';
import { REGIONS, TIERS } from '@/lib/data';
import { sfx } from '@/lib/fx';
import { useStore } from '@/lib/store';
import { ambassadorDraft } from '@/lib/ambassadorDraft';
import type { AmbDto } from '@/lib/server/ambassadors';
import type { TierId } from '@/lib/types';
import { clamp, fmt } from '@/lib/utils';
import next from 'next/dist/server/next';

type ActType = 'meetup' | 'merchant' | 'recruit';
const RATE: Record<ActType, number> = { meetup: 15, merchant: 10, recruit: 20 };
const UNIT: Record<ActType, string> = { meetup: 'attendees', merchant: 'vendors', recruit: 'recruits' };
const LEDGER_LABEL: Record<ActType, string> = { meetup: 'meetup attendees', merchant: 'merchants onboarded', recruit: 'Aspirers recruited' };

/* Tier cards. The reward line (last field) is hidden until the final amounts are confirmed —
   fill it in and set SHOW_TIER_REWARDS to true to show it again. Rewards still work (see RATE above). */
const SHOW_TIER_REWARDS = false;
const TIER_CARDS: [TierId, string, string, string, string][] = [
  ['champion', '01', 'Champion', 'Host local meetups. Earn Toro$ per verified attendee.', ''],
  ['lead', '02', 'Country Lead', 'Manage a team of Champions. Onboard Fulfillers and Builders.', ''],
  ['regional', '03', 'Regional Ambassador', 'Drive institutional partnerships and large-scale community growth.', ''],
];

/* Download icon (only used on this page) */
const Dl = ({ s = 15 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v11m0 0 4-4m-4 4-4-4M4 17v2.2A1.8 1.8 0 0 0 5.8 21h12.4a1.8 1.8 0 0 0 1.8-1.8V17" /></svg>
);

/* ---------- Ambassador toolkit files ---------- */
const TOOLKIT: Record<'logo' | 'deck' | 'copy', { name: string; mime: string; text: string }> = {
  logo: {
    name: 'toro-tribe-logo.svg', mime: 'image/svg+xml',
    text: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="240" viewBox="0 0 640 240"><rect width="640" height="240" rx="24" fill="#0A1C08"/><g transform="translate(48,52) scale(5.6)" fill="#C68642"><path d="M2 4q3 7 7 8l3 9 3-9q4-1 7-8-4 4-8 4h-4Q6 8 2 4z"/></g><text x="210" y="118" font-family="Arial Black,Arial" font-weight="900" font-size="44" fill="#F6EEE2">TORO TRIBE</text><text x="212" y="152" font-family="Arial" font-size="16" letter-spacing="6" fill="#9C9A83">TOROTEAMS · BY TORONET</text><text x="212" y="188" font-family="Arial" font-size="14" fill="#C68642">Earn by doing. Fulfill your Aspirations.</text></svg>`,
  },
  deck: {
    name: 'toro-tribe-pitch-deck.md', mime: 'text/markdown',
    text: `# Toro Tribe — Community Pitch Deck (10 slides)

1. COVER — Toro Tribe: Earn by doing. Fulfill your Aspirations.
2. PROBLEM — Talent has no trusted door; builders have no trusted bench.
3. INSIGHT — The ToroNet community is versatile: translators, scouts, designers, auditors.
4. SOLUTION — ToroTeams: a Work & Funding Engine. Bounties + escrow + Integrity.
5. HOW IT WORKS — Post → escrow lock (Rule 1) → claim → deliver → verify → pay.
6. INTEGRITY — On-time delivery + Builder reviews + wallet verification = trust that unlocks work.
7. TRACTION — 1M gasless transactions on ToroNet L1; 50 ranked Aspirers; 16 cities.
8. PROGRAMS — Incubator (milestone grants), Mentorship, Hackathons, Academy.
9. AMBASSADORS — Champion → Country Lead → Regional. Paid per verified impact.
10. ASK & SAFETY — Join, claim, deliver. Rule 4: ToroNet doesn't lend, grant or guarantee. It enables everyone of them to come together around your aspiration.

Voice: warm, direct, zero hype. Never promise returns.`,
  },
  copy: {
    name: 'toro-tribe-copy-guidelines.txt', mime: 'text/plain',
    text: `TORO TRIBE — CANONICAL COPY & VOICE

HERO
"Earn by doing. Fulfill your Aspirations."
Sub: ToroTeams is where the versatile ToroNet community comes together. Builders find talent. Fulfillers get work done. Aspirers earn Toro$ to fund their aspirations.

PILLARS
Work — Fulfill your Aspiration. Complete real tasks for ToroNet projects and earn Toro$.
Learn — Close the gap. Find incubators, mentorships, hackathons, and training through ToroTribe.
Lead — Grow the network. Become an Ambassador, guide your community, and earn Toro$ for verified impact.

RULES
Rule 1: The terms are always clear. Every bounty locks its reward in ToroTeams escrow before work begins.
Rule 4 (say it everywhere): ToroNet doesn't lend, grant or guarantee. It enables everyone of them to come together around your aspiration.

INTEGRITY
"Integrity is earned, not bought." Score rises with on-time delivery, positive Builder reviews, and wallet identity verification.

NEVER SAY: guaranteed returns, investment, interest, lending, free money.
ALWAYS SAY: verified work, escrow, aspiration, community, Toro$.`,
  },
};

function download(name: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}

/* Activity form draft survives leaving the page, like the prototype. */
let actDraft: { type: ActType; count: number; city: string; note: string } = { type: 'meetup', count: 5, city: '', note: '' };

export default function AmbassadorsPage() {
  const { amb, loadAmb, ready } = useStore();
  useEffect(() => { void loadAmb(); }, [loadAmb]);
  return (
    <div className="wrap">
      <div className="page-head">
        <div className="kicker" style={cssVars({ '--acc': 'var(--mag)' })}>Ambassadors · Lead</div>
        <h1>Grow Toronet Ecosystem. <span className="grad-mag">Become an Ambassador.</span></h1>
        <p className="sub">Help us grow our ecosystem. Ambassadors represent ToroNet in their local communities, onboard Fulfillers to ConnectWorld, and recruit Aspirers.</p>
      </div>
      <div className="tiers">
        {TIER_CARDS.map(([k, n, t, d, e], i) => (
          <div key={k} className="card tcard rv" style={cssVars({ '--ph': TIERS[k].hue, '--d': i })}>
            <div className="tn">{n} · TIER</div><h3>{t}</h3><p>{d}</p>{SHOW_TIER_REWARDS && e && <div className="earn">{e}</div>}
          </div>
        ))}
      </div>
      {amb?.admin && <AdminReview admin={amb.admin} />}
      {!amb || !ready ? <div className="empty"><div className="big">⏳</div><div>Loading…</div></div>
        : amb.status === 'approved' ? <Dashboard /> : amb.status === 'pending' ? <Pending /> : <Apply rejected={amb.status === 'rejected'} />}
      <div style={{ height: 30 }} />
    </div>
  );
}

/* ================= APPLY ================= */
function Apply({ rejected }: { rejected: boolean }) {
  const { S, toast, requireWallet, openDrawer } = useStore();
  const router = useRouter();
  const w = S.wallet;
  const eligible = w.connected && w.integrity >= 40;
  const [region, setRegion] = useState(ambassadorDraft.region || REGIONS[0]);
  const [city, setCity] = useState(ambassadorDraft.city);
  const [why, setWhy] = useState(ambassadorDraft.why);

  // Step 1 of the application. "Next" keeps these answers and opens the rest of the form.
  const next = (e: FormEvent) => {
    e.preventDefault();
    if (!city.trim() || why.trim().length < 20) { sfx('err'); toast({ msg: 'Tell us your city and what you are already building (20+ characters).', type: 'info' }); return; }
    requireWallet(() => {
      // the server checks this too; this just saves a step
      if (S.wallet.integrity < 40) {
        sfx('err');
        toast({ msg: <>Ambassadors start at Integrity <b>40+</b> — you&apos;re at {S.wallet.integrity}. Courses and bounties raise it fast.</>, type: 'info', icon: <Shield s={14} /> });
        return;
      }
      Object.assign(ambassadorDraft, { region, city: city.trim(), why: why.trim() });
      sfx('tick');
      router.push('/ambassadors/apply');
    });
  };

  return (
    <div className="learn-grid">
      <div className="card panel rv">
        <h3><Flag s={16} /> Apply · start as a Champion</h3>
        {rejected && <div className="enote" style={{ marginBottom: 14 }}>Your last application wasn&apos;t accepted. Keep building your Integrity and apply again.</div>}
        {!w.connected && (
          <div className="wallet-banner" style={{ marginBottom: 14 }}>
            <div className="t"><b>Connect your wallet first.</b><p>Your Integrity Score is your application.</p></div>
            <button className="btn btn-gold btn-sm" onClick={() => openDrawer({ type: 'wallet' })}><WalletIcon s={13} /> Connect</button>
          </div>
        )}
        <form onSubmit={next} noValidate>
          <div className="field"><label htmlFor="ambRegion">Region</label>
            <select className="input" id="ambRegion" value={region} onChange={(e) => setRegion(e.target.value)}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></div>
          <div className="field"><label htmlFor="ambCity">Your city *</label>
            <input className="input" id="ambCity" maxLength={40} placeholder="e.g. Lagos, NG" value={city} onChange={(e) => setCity(e.target.value)} /></div>
          <div className="field"><label htmlFor="ambWhy">Why you? What are you already building? *</label>
            <textarea className="input" id="ambWhy" rows={3} maxLength={400} placeholder="I run a weekly builders' circle in Yaba; 12 members, 3 wallets verified…" value={why} onChange={(e) => setWhy(e.target.value)} /></div>
          <div className="reqmeter" style={{ margin: '0 0 14px' }}>
            <div className="row"><span>Minimum Integrity · 40</span>
              <span className="mono" style={{ color: eligible ? 'var(--grn)' : 'var(--warn)' }}>{w.connected ? `${w.integrity} / 40 ${eligible ? '✓' : '— not yet'}` : 'connect wallet'}</span></div>
            <div className="prog"><i style={{ width: `${w.connected ? clamp((w.integrity / 40) * 100, 0, 100) : 0}%` }} /></div>
          </div>
          <button className={`btn ${eligible ? 'btn-gold' : 'btn-ghost soft-disabled'}`} type="submit">Next <Arrow s={13} /></button>
          {w.connected && !eligible && (
            <p style={{ marginTop: 8, fontSize: 11.5, color: 'var(--dim)' }}>Raise your score with <Link href="/opportunities?tab=academy" style={{ color: 'var(--cyan)', fontWeight: 700 }}>Academy courses</Link> and entry-level bounties.</p>
          )}
        </form>
      </div>
      <div className="card panel rv" style={cssVars({ '--d': 1 })}>
        <h3><Shield s={16} /> What Ambassadors do</h3>
        <p className="mut" style={{ fontSize: 13.5 }}>Ambassadors represent ToroNet in their local communities, onboard Fulfillers to ConnectWorld, and recruit Aspirers. Every verified action pays Toro$ and raises your Integrity.</p>
        <div className="lb-inputs" style={{ marginTop: 14 }}><span className="m"><Users s={12} /> Meetups</span><span className="m"><WalletIcon s={12} /> Merchant onboarding</span><span className="m"><Spark s={12} /> Aspirer recruitment</span></div>
      </div>
    </div>
  );
}

/* ================= PENDING ================= */
function Pending() {
  const { amb } = useStore();
  const a = amb!;
  return (
    <div className="card panel rv" style={{ maxWidth: 620 }}>
      <h3><Flag s={16} /> Application in review</h3>
      <div className="reviewing"><Clock s={15} /> The community circle is reviewing <b>&nbsp;{a.city || a.region}</b><span className="dots"><i /><i /><i /></span></div>
      <p className="mut" style={{ fontSize: 13, marginTop: 12 }}>“{a.why}”</p>
      <p className="dim" style={{ fontSize: 12, marginTop: 8 }}>We look for community leaders who are already actively building the Aspirations Economy.</p>
    </div>
  );
}

/* ================= DASHBOARD ================= */
function Dashboard() {
  const { S, toast, boardRows, opp, loadOpp, amb, ambAct } = useStore();
  useEffect(() => { void loadOpp(); }, [loadOpp]); // the training check reads Academy progress
  const a = amb!, w = S.wallet;
  const [act, setActState] = useState(actDraft);
  const [busy, setBusy] = useState(false);
  const setAct = (patch: Partial<typeof act>) => setActState((x) => (actDraft = { ...x, ...patch }));

  const acts = a.activities; // newest first, from the server
  const nextTier = a.tier === 'champion' ? { name: 'Country Lead', need: 10, ig: 65 } : a.tier === 'lead' ? { name: 'Regional Ambassador', need: 25, ig: 80 } : null;
  const trained = !!opp?.courses.find((x) => x.id === 'c3')?.completed;
  const completed = S.bounties.filter((b) => b.claimer === 'you' && b.status === 'done').length;
  const reward = act.count * RATE[act.type];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!act.city.trim() || act.note.trim().length < 8) { sfx('err'); toast({ msg: 'Add the city and a proof note (8+ characters) — verification needs evidence.', type: 'info' }); return; }
    if (busy) return;
    setBusy(true);
    void ambAct('activity-submit', { type: act.type, count: act.count, city: act.city.trim(), note: act.note.trim() }).then((d) => {
      setBusy(false);
      if (!d) return;
      setAct({ note: '' });
      sfx('tick');
      toast({ msg: `Activity submitted · ${fmt(reward)} Toro$ on verification`, type: 'info', icon: <Clock s={15} /> });
    });
  };

  const cancelActivity = (id: string) => {
    void ambAct('activity-cancel', { activityId: id }).then((d) => { if (d) toast({ msg: 'Activity cancelled', type: 'danger' }); });
  };

  const getFile = (k: keyof typeof TOOLKIT) => {
    const f = TOOLKIT[k];
    download(f.name, f.text, f.mime);
    sfx('tick');
    toast({ msg: 'Toolkit file downloaded — use it warmly.', type: 'success', icon: <Dl s={15} /> });
  };

  return (<>
    <div className="stat-grid">
      <div className="card stat rv"><div className="l">Toro$ earned</div><div className="v" style={{ color: 'var(--gold)' }}>{fmt(a.earned)}</div><div className="s">ambassador rewards</div></div>
      <div className="card stat rv" style={cssVars({ '--d': 1 })}><div className="l">Bounties completed</div><div className="v">{completed}</div><div className="s">verified deliveries</div></div>
      <div className="card stat rv" style={cssVars({ '--d': 2 })}><div className="l">Fulfillers onboarded</div><div className="v" style={{ color: 'var(--cyan)' }}>{a.onboarded}</div><div className="s">merchants + recruits</div></div>
      <div className="card stat rv" style={cssVars({ '--d': 3 })}><div className="l">Integrity Score</div><div className="v" style={{ color: 'var(--mint)' }}>{w.integrity}</div><div className="s"><TierBadge tier={a.tier} /></div></div>
    </div>

    <div className="dash-grid">
      <div>
        <div className="card panel rv">
          <h3><Flag s={16} /> Submit activity <span className="dim" style={{ fontSize: 11, fontWeight: 600, marginLeft: 'auto' }}>verified by the team · paid in Toro$</span></h3>
          <form onSubmit={submit} noValidate>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }} className="af-grid">
              <div className="field"><label htmlFor="aType">Activity type</label>
                <select className="input" id="aType" value={act.type} onChange={(e) => setAct({ type: e.target.value as ActType })}>
                  <option value="meetup">Local meetup</option>
                  <option value="merchant">Merchant onboarding</option>
                  <option value="recruit">Aspirer recruitment</option>
                </select></div>
              <div className="field"><label htmlFor="aCount">Verified count</label>
                <div className="stepper">
                  <button type="button" aria-label="Fewer" onClick={() => setAct({ count: clamp(act.count - 1, 1, 100) })}>−</button>
                  <input type="number" id="aCount" min={1} max={100} step={1} value={act.count} onChange={(e) => setAct({ count: clamp(parseInt(e.target.value) || 1, 1, 100) })} />
                  <button type="button" aria-label="More" onClick={() => setAct({ count: clamp(act.count + 1, 1, 100) })}>＋</button>
                  <span className="unit">{UNIT[act.type]}</span>
                </div></div>
            </div>
            <div className="field"><label htmlFor="aCity">City</label><input className="input" id="aCity" placeholder="e.g. Lagos, NG" maxLength={40} value={act.city} onChange={(e) => setAct({ city: e.target.value })} /></div>
            <div className="field"><label htmlFor="aNote">Proof note</label><textarea className="input" id="aNote" rows={2} placeholder="Attendee wallet IDs, storefront photos link, consent confirmation…" value={act.note} onChange={(e) => setAct({ note: e.target.value })} /></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button className="btn btn-gold" type="submit" disabled={busy}><Check s={13} /> {busy ? 'Submitting…' : 'Submit for verification'}</button>
              <span className="tcoin" style={{ fontSize: 15 }}><Coin s={15} /> {fmt(reward)} Toro$ on verification</span>
            </div>
          </form>
        </div>

        <div className="card panel rv" style={{ marginTop: 14, ...cssVars({ '--d': 1 }) }}>
          <h3><Clock s={16} /> Activity ledger</h3>
          {acts.length ? acts.map((x) => (
            <div key={x.id} className="act-row">
              <span className="ic">{x.type === 'meetup' ? <Users s={15} /> : x.type === 'merchant' ? <WalletIcon s={15} /> : <Spark s={15} />}</span>
              <div className="t">{x.count}× {LEDGER_LABEL[x.type]} · {x.city}<small>{x.note.slice(0, 60) || 'Proof submitted'}</small></div>
              {x.status === 'pending' ? (<>
                <span className="status st-review">Verifying…</span>
                <button className="ibtn" style={{ width: 28, height: 28 }} title="Cancel" onClick={() => cancelActivity(x.id)}><X s={12} /></button>
              </>) : x.status === 'rejected' ? (
                <span className="status st-cancelled">Not verified</span>
              ) : (<>
                <span className="tcoin"><Coin s={13} /> +{fmt(x.reward)}</span>
                <span className="status st-done">Verified ✓</span>
              </>)}
            </div>
          )) : <p className="dim" style={{ fontSize: 13 }}>No activity yet — host your first meetup or onboard your first merchant above.</p>}
          {nextTier && a.tier ? (
            <div className="tierbar">
              <div className="row"><span>Next tier · {nextTier.name}</span><span className="mono" style={{ color: TIERS[a.tier].hue }}>{a.verified}/{nextTier.need} verified · {w.integrity}/{nextTier.ig} integrity</span></div>
              <div className="prog gold"><i style={{ width: `${clamp(Math.min(a.verified / nextTier.need, w.integrity / nextTier.ig) * 100, 0, 100)}%` }} /></div>
            </div>
          ) : <div className="enote good" style={{ marginTop: 12 }}>🐂 Top tier reached — you drive the region.</div>}
        </div>
      </div>

      <div>
        <div className="card panel rv" style={cssVars({ '--d': 1 })}>
          <h3><Dl s={16} /> My toolkit</h3>
          <div className="toolkit">
            <button className="tool" onClick={() => getFile('logo')}><span className="ic"><Bull s={17} /></span><span className="t">Logo pack<small>SVG · dark &amp; light marks</small></span><span className="dl"><Dl /></span></button>
            <button className="tool" onClick={() => getFile('deck')}><span className="ic"><Rocket s={17} /></span><span className="t">Pitch deck outline<small>10 slides · Markdown</small></span><span className="dl"><Dl /></span></button>
            <button className="tool" onClick={() => getFile('copy')}><span className="ic"><Book s={17} /></span><span className="t">Canonical copy &amp; voice<small>Rules 1 &amp; 4 · TXT</small></span><span className="dl"><Dl /></span></button>
          </div>
          <div className="act-row" style={{ marginTop: 12 }}>
            <span className="ic" style={{ color: trained ? 'var(--grn)' : 'var(--warn)' }}>{trained ? <Check s={15} /> : <Book s={15} />}</span>
            <div className="t">Ambassador training<small>{trained ? 'Completed ✓' : 'Community Growth Playbook required'}</small></div>
            {!trained && <Link className="btn btn-ghost btn-sm" href="/opportunities?tab=academy">Train</Link>}
          </div>
        </div>
        <div className="card panel rv" style={{ ...cssVars({ '--d': 2 }), marginTop: 14 }}>
          <h3><Globe s={16} /> Ambassador leaderboard</h3>
          {boardRows().filter((r) => r.tier).slice(0, 6).map((m, i) => (
            <div key={m.id} className="mini-row">
              <span className="rk">#{i + 1}</span>
              <Avatar name={m.name} hue={TIERS[m.tier!].hue} size={28} />
              <span className="nm">{m.name}{m.you && <> <span className="dim">(you)</span></>}</span>
              <span className="er">{fmt(m.earned)} T$</span>
            </div>
          ))}
          <Link className="btn btn-ghost btn-sm" style={{ marginTop: 10, width: '100%' }} href="/integrity">Full board <Arrow s={12} /></Link>
        </div>
      </div>
    </div>
  </>);
}

/* ================= ADMIN REVIEW ================= */
function AdminReview({ admin }: { admin: NonNullable<AmbDto['admin']> }) {
  const { ambAct, toast } = useStore();
  const [busy, setBusy] = useState(false);
  const run = (action: string, body: unknown, done: string) => {
    if (busy) return;
    setBusy(true);
    void ambAct(action, body).then((d) => { setBusy(false); if (d) { sfx('tick'); toast({ msg: done, type: 'success' }); } });
  };
  return (
    <div className="card panel rv" style={{ marginBottom: 18 }}>
      <h3><Shield s={16} /> Admin review · Ambassadors</h3>
      {!admin.applications.length && !admin.activities.length && <p className="dim" style={{ fontSize: 12.5 }}>Nothing waiting for review.</p>}
      {admin.applications.map((p) => (
        <div key={p.id} className="act-row">
          <span className="ic" style={{ color: 'var(--mag)' }}><Flag s={15} /></span>
          <div className="t">{p.member.name} · {p.city}, {p.region}<small>Integrity {p.member.integrity} — {p.why.slice(0, 90)}</small></div>
          <button className="btn btn-grow btn-sm" disabled={busy} onClick={() => run('application-decide', { profileId: p.id, decision: 'accept' }, `${p.member.name} is now a Champion`)}>Accept</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run('application-decide', { profileId: p.id, decision: 'reject' }, `${p.member.name}'s application rejected`)}>Reject</button>
        </div>
      ))}
      {admin.activities.map((x) => (
        <div key={x.id} className="act-row">
          <span className="ic">{x.type === 'meetup' ? <Users s={15} /> : x.type === 'merchant' ? <WalletIcon s={15} /> : <Spark s={15} />}</span>
          <div className="t">{x.member} · {x.count}× {LEDGER_LABEL[x.type]} · {x.city}<small>{x.note.slice(0, 90)}</small></div>
          <button className="btn btn-gold btn-sm" disabled={busy} onClick={() => run('activity-verify', { activityId: x.id, decision: 'approve' }, `Paid ${fmt(x.reward)} Toro$ to ${x.member}`)}>Verify &amp; pay {fmt(x.reward)}</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run('activity-verify', { activityId: x.id, decision: 'reject' }, 'Activity rejected')}>Reject</button>
        </div>
      ))}
    </div>
  );
}