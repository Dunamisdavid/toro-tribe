'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Book, Cal, Check, Clock, Coin, Globe, Lock, Rocket, Shield, Spark, Users } from '@/components/icons';
import { Avatar, PTag, cssVars } from '@/components/ui';
import { P } from '@/lib/data';
import { sfx } from '@/lib/fx';
import { useStore } from '@/lib/store';
import type { ProjectId } from '@/lib/types';
import { fmt } from '@/lib/utils';

type Tab = 'incubator' | 'mentorship' | 'hackathons' | 'academy';
const TABS: [Tab, string, ReactNode, string][] = [
  ['incubator', 'Incubator', <Rocket key="r" s={15} />, '#D4A573'],
  ['mentorship', 'Mentorship', <Users key="u" s={15} />, '#C78A48'],
  ['hackathons', 'Hackathons', <Spark key="s" s={15} />, '#C68642'],
  ['academy', 'Academy', <Book key="b" s={15} />, '#BF7F3B'],
];
const isTab = (t: string | null): t is Tab => !!t && TABS.some(([k]) => k === t);

export default function OpportunitiesPage() {
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get('tab');
  const tab: Tab = isTab(q) ? q : 'incubator';
  const { opp, loadOpp } = useStore();
  useEffect(() => { void loadOpp(); }, [loadOpp]);

  return (
    <div className="wrap">
      <div className="page-head">
        <div className="kicker" style={cssVars({ '--acc': 'var(--vio)' })}>Opportunities · Learn &amp; Grow</div>
        <h1>Don&apos;t just learn. <span className="grad-net">Grow.</span></h1>
        <p className="sub">Fulfilling your aspirations requires your personal growth. Access the programs that will take your community to the next level.</p>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map(([k, l, ic, h]) => (
          <button key={k} className={`tab ${tab === k ? 'on' : ''}`} style={cssVars({ '--ph': h })} role="tab" aria-selected={tab === k}
            onClick={() => router.replace(`/opportunities?tab=${k}`, { scroll: false })}>{ic} {l}</button>
        ))}
      </div>
      {!opp ? (
        <div className="empty"><div className="big">⏳</div><div>Loading opportunities…</div></div>
      ) : (<>
        {tab === 'incubator' && <Incubator />}
        {tab === 'mentorship' && <Mentors />}
        {tab === 'hackathons' && <Hackathons />}
        {tab === 'academy' && <Academy />}
      </>)}
      <div style={{ height: 30 }} />
    </div>
  );
}

/* one server action at a time per button group, so double-clicks can't send it twice */
function useBusy() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async <T,>(key: string, fn: () => Promise<T>) => {
    if (busy) return null;
    setBusy(key);
    try { return await fn(); } finally { setBusy(null); }
  };
  return { busy, run };
}
const hueOf = (project: string) => (P[project as ProjectId] ?? P.community).hue;

/* ================= INCUBATOR ================= */
const MILESTONE_NOTES = ['Working prototype on ToroNet primitives', 'Beta with 20 real users', 'Public launch + raise-ready metrics'];
const ALUMNI = [
  ['SusuPay', 'Group savings circles with escrowed rounds — 400 weekly users.'],
  ['FarmLedger', 'Harvest receipts that AgriFi co-ops actually use.'],
  ['RecycleRadar', 'Live map of Plastoken collection points across Accra.'],
];

function Incubator() {
  const { opp, oppAct, toast, requireWallet, openModal } = useStore();
  const { busy, run } = useBusy();
  const inc = opp!.incubator, admin = opp!.admin;

  const apply = () => requireWallet(() => openModal({
    title: 'Apply · Incubator Cohort 2',
    sub: 'Milestone grants: 500 → 750 → 1,250 Toro$. Your Integrity Score is part of the application.',
    body: (<>
      <div className="field"><label htmlFor="icName">Project name</label><input className="input" id="icName" maxLength={40} placeholder="e.g. SusuPay" /></div>
      <div className="field"><label htmlFor="icPitch">One-liner — the real problem you solve</label><textarea className="input" id="icPitch" rows={2} maxLength={160} placeholder="Group savings circles with escrowed rounds for market women." /></div>
      <div className="field"><label htmlFor="icFocus">Track</label><select className="input" id="icFocus"><option>Payments</option><option>Agri</option><option>Climate</option><option>Dev tools</option><option>Community</option></select></div>
    </>),
    okLabel: 'Submit application',
    onOk: (box) => {
      const projectName = (box.querySelector('#icName') as HTMLInputElement).value.trim();
      const pitch = (box.querySelector('#icPitch') as HTMLTextAreaElement).value.trim();
      const track = (box.querySelector('#icFocus') as HTMLSelectElement).value;
      if (!projectName || pitch.length < 12) { sfx('err'); toast({ msg: 'Give the circle a name and a real one-liner (12+ chars).', type: 'info' }); return false; }
      void oppAct('incubator-apply', { projectName, pitch, track }).then((d) => {
        if (d) { sfx('tick'); toast({ msg: <>Application in review · <b>{projectName}</b></>, type: 'info', icon: <Rocket s={15} /> }); }
      });
    },
  }));

  const withdraw = () => run('withdraw', async () => {
    if (await oppAct('incubator-withdraw')) toast({ msg: 'Application withdrawn', type: 'danger' });
  });

  const submitMilestone = (position: number) => run('m' + position, async () => {
    if (await oppAct('milestone-submit', { position })) { sfx('tick'); toast({ msg: `Milestone ${position} submitted — verifiers reviewing`, type: 'info', icon: <Rocket s={15} /> }); }
  });

  let stateBlock: ReactNode;
  if (inc.status === 'none' || inc.status === 'rejected')
    stateBlock = (<>
      {inc.status === 'rejected' && <div className="enote" style={{ margin: '0 0 12px' }}>Your last application wasn&apos;t accepted. Raise your Integrity and apply again.</div>}
      <button className="btn btn-net" onClick={apply}><Rocket s={14} /> Apply for Cohort 2</button>
    </>);
  else if (inc.status === 'pending')
    stateBlock = (
      <div className="reviewing"><Clock s={15} /> <b>{inc.projectName}</b> · application in review<span className="dots"><i /><i /><i /></span>
        <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={withdraw} disabled={!!busy}>Withdraw</button></div>
    );
  else
    stateBlock = (<>
      <div className="enote good" style={{ margin: '0 0 12px' }}>✓ <b>{inc.projectName}</b> accepted · {inc.track} track · demo day Jan 30, 2027</div>
      <div className="milestones">
        {inc.milestones.map((m, i) => {
          const prevPaid = i === 0 || inc.milestones[i - 1].state === 'paid';
          const act = m.state === 'paid' ? <span className="status st-done">Paid ✓</span>
            : m.state === 'pending' ? <span className="status st-review">Verifying…</span>
            : prevPaid ? <button className="btn btn-grow btn-sm" onClick={() => submitMilestone(m.position)} disabled={!!busy}>Submit milestone</button>
            : <span className="dim" style={{ fontSize: 11 }}><Lock s={11} /> after M{i}</span>;
          return (
            <div key={m.position} className={`mstone ${m.state}`}>
              <span className="n">{m.state === 'paid' ? <Check s={12} /> : `M${m.position}`}</span>
              <div className="t">{m.label}<small>{MILESTONE_NOTES[i]}</small></div>
              <span className="tcoin"><Coin s={13} /> {fmt(m.amount)}</span>
              {act}
            </div>
          );
        })}
      </div>
    </>);

  // admins: accept applications and verify milestones (verifying pays the grant)
  const decide = (applicationId: string, decision: 'accept' | 'reject', name: string) => run('d' + applicationId, async () => {
    if (await oppAct('incubator-decide', { applicationId, decision })) toast({ msg: `${name} ${decision === 'accept' ? 'accepted' : 'rejected'}`, type: decision === 'accept' ? 'success' : 'danger' });
  });
  const verify = (applicationId: string, position: number, amount: number, label: string, member: string) => run('v' + applicationId + position, async () => {
    if (await oppAct('milestone-verify', { applicationId, position })) { sfx('chord'); toast({ msg: <>Paid <b>{fmt(amount)} Toro$</b> to {member} · {label} milestone · Integrity +4</>, type: 'success', icon: <Coin s={15} /> }); }
  });

  return (
    <div className="learn-grid">
      <div className="card spotlight rv" style={cssVars({ '--ph': '#D4A573' })}>
        <div className="kicker" style={cssVars({ '--acc': 'var(--vio)' })}>Tab 1 · Incubator</div>
        <h3 className="disp" style={{ fontSize: 21, margin: '10px 0 8px' }}>Your Ambition is the Next Big Asset.</h3>
        <p className="mut" style={{ fontSize: 13.5, marginBottom: 14 }}>Apply for the ToroTeams Cohort Incubator. Get milestone-based grant funding in Toro$ to build your project — no equity, no repayment, just verified delivery.</p>
        {stateBlock}
        <p className="dim" style={{ fontSize: 11.5, marginTop: 14 }}><Cal s={11} /> Dates: Coming soon · 8 weeks · 12 teams · grants release on verified milestones</p>
      </div>
      <div>
        {admin && (
          <div className="card panel rv" style={{ marginBottom: 14 }}>
            <h3><Shield s={15} /> Admin review · Cohort 2</h3>
            {!admin.applications.length && !admin.milestones.length && <p className="dim" style={{ fontSize: 12.5 }}>Nothing waiting for review.</p>}
            {admin.applications.map((a) => (
              <div key={a.id} className="act-row">
                <span className="ic" style={{ color: 'var(--vio)' }}><Rocket s={15} /></span>
                <div className="t">{a.projectName} · {a.track}<small>{a.member.name} · Integrity {a.member.integrity} — {a.pitch}</small></div>
                <button className="btn btn-grow btn-sm" onClick={() => decide(a.id, 'accept', a.projectName)} disabled={!!busy}>Accept</button>
                <button className="btn btn-ghost btn-sm" onClick={() => decide(a.id, 'reject', a.projectName)} disabled={!!busy}>Reject</button>
              </div>
            ))}
            {admin.milestones.map((m) => (
              <div key={m.applicationId + m.position} className="act-row">
                <span className="ic" style={{ color: 'var(--gold)' }}><Coin s={15} /></span>
                <div className="t">{m.projectName} · M{m.position} {m.label}<small>{m.member} · {fmt(m.amount)} Toro$ grant</small></div>
                <button className="btn btn-gold btn-sm" onClick={() => verify(m.applicationId, m.position, m.amount, m.label, m.member)} disabled={!!busy}>Verify &amp; pay</button>
              </div>
            ))}
          </div>
        )}
        <div className="card panel rv" style={cssVars({ '--d': 1 })}>
          <h3><Spark s={15} /> Cohort 1 · shipped</h3>
          {ALUMNI.map(([n, d]) => (
            <div key={n} className="act-row"><span className="ic" style={{ color: 'var(--vio)' }}><Rocket s={15} /></span><div className="t">{n}<small>{d}</small></div><span className="status st-done">Alumni</span></div>
          ))}
        </div>
        <div className="card panel rv" style={{ ...cssVars({ '--d': 2 }), marginTop: 14 }}>
          <h3><Shield s={15} /> How selection works</h3>
          <p className="mut" style={{ fontSize: 13 }}>Your Integrity Score is part of your application. Delivery history predicts delivery — complete bounties on time before you apply, and bring a first prototype, not a pitch deck.</p>
        </div>
      </div>
    </div>
  );
}

/* ================= MENTORSHIP ================= */
function Mentors() {
  const { opp, oppAct, toast, requireWallet } = useStore();
  const { busy, run } = useBusy();
  const book = (id: string, name: string, date: string) => requireWallet(() => {
    void run('b' + id, async () => {
      if (await oppAct('mentor-book', { mentorId: id })) { sfx('connect'); toast({ msg: <>Session booked with <b>{name}</b> · {date}</>, type: 'success', icon: <Cal s={15} /> }); }
    });
  });
  const cancel = (id: string) => run('c' + id, async () => {
    if (await oppAct('mentor-cancel', { mentorId: id })) toast({ msg: 'Session cancelled — slot returned', type: 'danger' });
  });

  return (<>
    <p className="mut rv" style={{ maxWidth: 640, marginBottom: 18, fontSize: 14.5 }}>
      <b style={{ color: 'var(--cyan)' }}>Learn from those who climbed before you.</b> Connect with experienced Builders and Backers in the ToroNet ecosystem. Sessions are free — mentors earn Toro$ from the community pool when you show up.
    </p>
    <div className="opp-grid">
      {opp!.mentors.map((m, i) => (
        <div key={m.id} className="card ocard rv" style={cssVars({ '--ph': hueOf(m.project), '--d': i })}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Avatar name={m.name} hue={hueOf(m.project)} size={44} />
            <div><h3>{m.name}</h3><div className="dim" style={{ fontSize: 12 }}>{m.role} · {m.region}</div></div>
          </div>
          <PTag project={(m.project in P ? m.project : 'community') as ProjectId} />
          <div className="meta">{m.expertise.map((e) => <span key={e} className="m">{e}</span>)}</div>
          <div className="meta"><span className="m"><Users s={11} /> {m.slotsLeft} slots left</span><span className="m"><Cal s={11} /> {m.sessionDate}</span></div>
          <div className="foot">
            {m.booked ? (<>
              <span className="status st-done">Session booked ✓</span>
              <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => cancel(m.id)} disabled={!!busy}>Cancel</button>
            </>) : m.slotsLeft === 0 ? (
              <span className="status st-claimed">Fully booked</span>
            ) : (<>
              <button className="btn btn-net btn-sm" onClick={() => book(m.id, m.name, m.sessionDate)} disabled={!!busy}><Cal s={13} /> Request session</button>
              <span className="dim" style={{ fontSize: 11.5, marginLeft: 'auto' }}>45 min · video</span>
            </>)}
          </div>
        </div>
      ))}
    </div>
  </>);
}

/* ================= HACKATHONS ================= */
const pill = { padding: '3px 9px', borderRadius: 12, background: 'var(--surf2)', border: '1px solid var(--line)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 } as const;
const sizesFor = (range: string) => {
  const [lo, hi] = range.split(/[–-]/).map((n) => parseInt(n, 10));
  return lo && hi && hi >= lo ? Array.from({ length: hi - lo + 1 }, (_, k) => lo + k) : [2, 3, 4, 5];
};

function Hackathons() {
  const { opp, oppAct, toast, requireWallet, openModal } = useStore();
  const { busy, run } = useBusy();
  const register = (h: NonNullable<typeof opp>['hackathons'][number]) => requireWallet(() => openModal({
    title: 'Register · ' + h.title,
    sub: `${h.dates} · ${h.place} · ${fmt(h.prize)} Toro$ prize pool`,
    body: (<>
      <div className="field"><label htmlFor="hkTeam">Team name</label><input className="input" id="hkTeam" maxLength={30} placeholder="e.g. Balogun Builders" /></div>
      <div className="field"><label htmlFor="hkSize">Team size</label><select className="input" id="hkSize">{sizesFor(h.teamSize).map((n) => <option key={n}>{n}</option>)}</select></div>
    </>),
    okLabel: 'Register team',
    onOk: (box) => {
      const name = (box.querySelector('#hkTeam') as HTMLInputElement).value.trim();
      if (name.length < 2) { sfx('err'); toast({ msg: 'Give your team a name.', type: 'info' }); return false; }
      const size = +(box.querySelector('#hkSize') as HTMLSelectElement).value;
      void oppAct('hack-register', { hackathonId: h.id, name, size }).then((d) => {
        if (d) { sfx('chord'); toast({ msg: <><b>{name}</b> registered for {h.title} 🎉</>, type: 'success', icon: <Spark s={15} /> }); }
      });
    },
  }));
  const unregister = (id: string) => run('u' + id, async () => {
    if (await oppAct('hack-unregister', { hackathonId: id })) toast({ msg: 'Registration withdrawn', type: 'danger' });
  });

  return (<>
    <p className="mut rv" style={{ maxWidth: 640, marginBottom: 18, fontSize: 14.5 }}>
      <b style={{ color: 'var(--gold)' }}>Build in Action. Sync to ToroNet.</b> Register for upcoming global and regional hackathons. Form teams, solve real-world problems, and pitch to Backers.
    </p>
    <div className="opp-grid">
      {opp!.hackathons.map((h, i) => (
        <div key={h.id} className="card ocard rv" style={cssVars({ '--ph': h.hue, '--d': i })}>
          <div className="nmeta"><span style={pill}><Cal s={11} /> {h.dates}</span><span style={pill}><Globe s={11} /> {h.place}</span></div>
          <h3>{h.title}</h3>
          <p className="desc">{h.description}</p>
          <div className="meta">
            <span className="m"><Users s={11} /> teams of {h.teamSize}</span>
            <span className="m" style={{ color: 'var(--gold)', borderColor: 'rgba(198,134,66,.35)' }}><Coin s={11} /> {fmt(h.prize)} T$ prize pool</span>
          </div>
          {h.team && <div className="enote good" style={{ margin: 0 }}>✓ Registered as <b>{h.team.name}</b> · {h.team.size} members · brief drops 48h before start</div>}
          <div className="foot">
            {h.team ? (<>
              <span className="status st-done">Registered ✓</span>
              <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => unregister(h.id)} disabled={!!busy}>Unregister</button>
            </>) : <button className="btn btn-gold btn-sm" onClick={() => register(h)}><Spark s={13} /> Register team</button>}
          </div>
        </div>
      ))}
    </div>
  </>);
}

/* ================= ACADEMY ================= */
function Academy() {
  const { opp, oppAct, toast, requireWallet, celebrate } = useStore();
  const { busy, run } = useBusy();

  const enroll = (id: string, title: string, reward: number) => requireWallet(() => {
    void run('e' + id, async () => {
      if (await oppAct('course-enroll', { courseId: id })) { sfx('tick'); toast({ msg: <>Enrolled · <b>{title}</b> — finish to earn {fmt(reward)} Toro$</>, type: 'success', icon: <Book s={15} /> }); }
    });
  });
  const lesson = (id: string, btn: HTMLElement) => run('l' + id, async () => {
    const d = await oppAct('course-lesson', { courseId: id });
    const c = d?.courses.find((x) => x.id === id);
    if (!c) return;
    if (c.completed) celebrate(c.reward, c.integrityBoost, `Completed “${c.title.slice(0, 30)}…”`, btn);
    else { sfx('tick'); toast({ msg: `Lesson ${c.done}/${c.lessons.length} ✓ · next: ${c.lessons[c.done]}`, type: 'success', dur: 3200 }); }
  });
  const drop = (id: string, title: string) => run('d' + id, async () => {
    if (await oppAct('course-drop', { courseId: id })) toast({ msg: `Dropped “${title.slice(0, 30)}…”`, type: 'danger' });
  });

  return (<>
    <p className="mut rv" style={{ maxWidth: 660, marginBottom: 18, fontSize: 14.5 }}>
      <b style={{ color: 'var(--grn)' }}>ToroTeams Academy.</b> Take courses on blockchain development, community growth, and how to launch a Kickstarter-style raise on ToroNet. Finish a course to earn Toro$ and raise your Integrity Score.
    </p>
    <div className="opp-grid">
      {opp!.courses.map((c, i) => {
        const total = c.lessons.length;
        const pct = Math.round((c.done / total) * 100);
        return (
          <div key={c.id} className="card ocard rv" style={cssVars({ '--ph': c.hue, '--d': i })}>
            <div className="nmeta"><span style={{ color: c.hue, fontWeight: 800, fontSize: 11, letterSpacing: '.1em', textTransform: 'uppercase' }}>{c.level}</span><span>{total} lessons · {c.minutes} min</span></div>
            <h3>{c.title}</h3>
            {c.enrolled ? (<>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, marginBottom: 5 }}>
                  <span className="mut">{c.done}/{total} lessons</span><span className="mono" style={{ color: c.hue }}>{pct}%</span>
                </div>
                <div className="prog"><i style={{ width: `${pct}%` }} /></div>
              </div>
              {!c.completed
                ? <p className="desc" style={{ fontSize: 12 }}>Next: <b style={{ color: 'var(--text)' }}>{c.lessons[c.done]}</b></p>
                : <div className="enote good" style={{ margin: 0 }}>🎓 Completed — certificate in your wallet</div>}
            </>) : (
              <p className="desc">Earn <b className="tcoin">{fmt(c.reward)} Toro$</b> and <b style={{ color: 'var(--mint)' }}>+{c.integrityBoost} Integrity</b> on completion.</p>
            )}
            <div className="foot">
              {!c.enrolled ? <button className="btn btn-grow btn-sm" onClick={() => enroll(c.id, c.title, c.reward)} disabled={!!busy}><Book s={13} /> Enroll free</button>
                : !c.completed ? (<>
                  <button className="btn btn-grow btn-sm" onClick={(e) => lesson(c.id, e.currentTarget)} disabled={!!busy}><Check s={12} /> {busy === 'l' + c.id ? 'Saving…' : `Complete lesson ${c.done + 1}`}</button>
                  <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => drop(c.id, c.title)} disabled={!!busy}>Drop</button>
                </>) : (<>
                  <span className="tcoin"><Coin s={14} /> +{fmt(c.reward)} earned</span>
                  <span className="ib" style={{ marginLeft: 'auto' }}><Shield s={11} /> +{c.integrityBoost}</span>
                </>)}
            </div>
          </div>
        );
      })}
    </div>
  </>);
}