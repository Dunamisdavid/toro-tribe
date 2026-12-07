'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { Book, Cal, Check, Clock, Coin, Globe, Lock, Rocket, Shield, Spark, Users } from '@/components/icons';
import { Avatar, PTag, cssVars } from '@/components/ui';
import { COURSES, HACKS, MENTORS, P } from '@/lib/data';
import { sfx } from '@/lib/fx';
import { useStore } from '@/lib/store';
import { clone, fmt, now } from '@/lib/utils';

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
      {tab === 'incubator' && <Incubator />}
      {tab === 'mentorship' && <Mentors />}
      {tab === 'hackathons' && <Hackathons />}
      {tab === 'academy' && <Academy />}
      <div style={{ height: 30 }} />
    </div>
  );
}

/* ================= INCUBATOR ================= */
const MILESTONE_NOTES = ['Working prototype on ToroNet primitives', 'Beta with 20 real users', 'Public launch + raise-ready metrics'];
const ALUMNI = [
  ['SusuPay', 'Group savings circles with escrowed rounds — 400 weekly users.'],
  ['FarmLedger', 'Harvest receipts that AgriFi co-ops actually use.'],
  ['RecycleRadar', 'Live map of Plastoken collection points across Accra.'],
];

function Incubator() {
  const { S, update, toast, requireWallet, openModal } = useStore();
  const inc = S.apps.incubator;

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
      const name = (box.querySelector('#icName') as HTMLInputElement).value.trim();
      const pitch = (box.querySelector('#icPitch') as HTMLTextAreaElement).value.trim();
      const focus = (box.querySelector('#icFocus') as HTMLSelectElement).value;
      if (!name || pitch.length < 12) { sfx('err'); toast({ msg: 'Give the circle a name and a real one-liner (12+ chars).', type: 'info' }); return false; }
      update((s) => { Object.assign(s.apps.incubator, { status: 'pending', dueAt: now() + 8000, name, pitch, focus }); });
      sfx('tick');
      toast({ msg: <>Application in review · <b>{name}</b></>, type: 'info', icon: <Rocket s={15} /> });
    },
  }));

  const withdraw = () => {
    const snap = clone(inc);
    update((s) => { Object.assign(s.apps.incubator, { status: 'none', dueAt: null }); });
    toast({ msg: 'Application withdrawn', type: 'danger', action: { label: 'Undo', fn: () => update((s) => { s.apps.incubator = snap; }) } });
  };

  const submitMilestone = (i: number) => {
    const m = inc.milestones[i];
    if (!m || m.state !== 'todo' || (i > 0 && inc.milestones[i - 1].state !== 'paid')) return;
    update((s) => { const x = s.apps.incubator.milestones[i]; x.state = 'pending'; x.dueAt = now() + 6000; });
    sfx('tick');
    toast({ msg: `Milestone ${i + 1} submitted — verifiers reviewing`, type: 'info', icon: <Rocket s={15} /> });
  };

  let stateBlock: ReactNode;
  if (inc.status === 'none') stateBlock = <button className="btn btn-net" onClick={apply}><Rocket s={14} /> Apply for Cohort 2</button>;
  else if (inc.status === 'pending')
    stateBlock = (
      <div className="reviewing"><Clock s={15} /> Application in review · <span className="mono" data-due={inc.dueAt ?? ''} /><span className="dots"><i /><i /><i /></span>
        <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={withdraw}>Withdraw</button></div>
    );
  else
    stateBlock = (<>
      <div className="enote good" style={{ margin: '0 0 12px' }}>✓ <b>{inc.name}</b> accepted · {inc.focus} track · demo day Jan 30, 2027</div>
      <div className="milestones">
        {inc.milestones.map((m, i) => {
          const prevPaid = i === 0 || inc.milestones[i - 1].state === 'paid';
          const act = m.state === 'paid' ? <span className="status st-done">Paid ✓</span>
            : m.state === 'pending' ? <span className="status st-review">Verifying · <span className="mono" data-due={m.dueAt ?? ''} /></span>
            : prevPaid ? <button className="btn btn-grow btn-sm" onClick={() => submitMilestone(i)}>Submit milestone</button>
            : <span className="dim" style={{ fontSize: 11 }}><Lock s={11} /> after M{i}</span>;
          return (
            <div key={i} className={`mstone ${m.state}`}>
              <span className="n">{m.state === 'paid' ? <Check s={12} /> : `M${i + 1}`}</span>
              <div className="t">{m.label}<small>{MILESTONE_NOTES[i]}</small></div>
              <span className="tcoin"><Coin s={13} /> {fmt(m.amount)}</span>
              {act}
            </div>
          );
        })}
      </div>
    </>);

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
  const { S, update, toast, requireWallet } = useStore();
  const book = (id: string) => requireWallet(() => {
    const m = MENTORS.find((x) => x.id === id)!;
    update((s) => { s.apps.mentors[id] = { booked: true }; });
    sfx('connect');
    toast({ msg: <>Session booked with <b>{m.name}</b> · {m.date}</>, type: 'success', icon: <Cal s={15} /> });
  });
  const cancel = (id: string) => {
    const snap = clone(S.apps.mentors[id]);
    update((s) => { delete s.apps.mentors[id]; });
    toast({ msg: 'Session cancelled — slot returned', type: 'danger', action: { label: 'Undo', fn: () => update((s) => { s.apps.mentors[id] = snap; }) } });
  };

  return (<>
    <p className="mut rv" style={{ maxWidth: 640, marginBottom: 18, fontSize: 14.5 }}>
      <b style={{ color: 'var(--cyan)' }}>Learn from those who climbed before you.</b> Connect with experienced Builders and Backers in the ToroNet ecosystem. Sessions are free — mentors earn Toro$ from the community pool when you show up.
    </p>
    <div className="opp-grid">
      {MENTORS.map((m, i) => {
        const booked = !!S.apps.mentors[m.id];
        return (
          <div key={m.id} className="card ocard rv" style={cssVars({ '--ph': P[m.project].hue, '--d': i })}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Avatar name={m.name} hue={P[m.project].hue} size={44} />
              <div><h3>{m.name}</h3><div className="dim" style={{ fontSize: 12 }}>{m.role} · {m.region}</div></div>
            </div>
            <PTag project={m.project} />
            <div className="meta">{m.expertise.map((e) => <span key={e} className="m">{e}</span>)}</div>
            <div className="meta"><span className="m"><Users s={11} /> {m.slots - (booked ? 1 : 0)} slots left</span><span className="m"><Cal s={11} /> {m.date}</span></div>
            <div className="foot">
              {booked ? (<>
                <span className="status st-done">Session booked ✓</span>
                <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => cancel(m.id)}>Cancel</button>
              </>) : (<>
                <button className="btn btn-net btn-sm" onClick={() => book(m.id)}><Cal s={13} /> Request session</button>
                <span className="dim" style={{ fontSize: 11.5, marginLeft: 'auto' }}>45 min · video</span>
              </>)}
            </div>
          </div>
        );
      })}
    </div>
  </>);
}

/* ================= HACKATHONS ================= */
const pill = { padding: '3px 9px', borderRadius: 12, background: 'var(--surf2)', border: '1px solid var(--line)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 } as const;

function Hackathons() {
  const { S, update, toast, requireWallet, openModal } = useStore();
  const register = (id: string) => {
    const h = HACKS.find((x) => x.id === id)!;
    requireWallet(() => openModal({
      title: 'Register · ' + h.title,
      sub: `${h.dates} · ${h.place} · ${fmt(h.prize)} Toro$ prize pool`,
      body: (<>
        <div className="field"><label htmlFor="hkTeam">Team name</label><input className="input" id="hkTeam" maxLength={30} placeholder="e.g. Balogun Builders" /></div>
        <div className="field"><label htmlFor="hkSize">Team size</label><select className="input" id="hkSize">{[2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></div>
      </>),
      okLabel: 'Register team',
      onOk: (box) => {
        const team = (box.querySelector('#hkTeam') as HTMLInputElement).value.trim();
        if (!team) { sfx('err'); return false; }
        const size = +(box.querySelector('#hkSize') as HTMLSelectElement).value;
        update((s) => { s.apps.hacks[id] = { team, size }; });
        sfx('chord');
        toast({ msg: <><b>{team}</b> registered for {h.title} 🎉</>, type: 'success', icon: <Spark s={15} /> });
      },
    }));
  };
  const unregister = (id: string) => {
    const snap = clone(S.apps.hacks[id]);
    update((s) => { delete s.apps.hacks[id]; });
    toast({ msg: 'Registration withdrawn', type: 'danger', action: { label: 'Undo', fn: () => update((s) => { s.apps.hacks[id] = snap; }) } });
  };

  return (<>
    <p className="mut rv" style={{ maxWidth: 640, marginBottom: 18, fontSize: 14.5 }}>
      <b style={{ color: 'var(--gold)' }}>Build in Action. Sync to ToroNet.</b> Register for upcoming global and regional hackathons. Form teams, solve real-world problems, and pitch to Backers.
    </p>
    <div className="opp-grid">
      {HACKS.map((h, i) => {
        const reg = S.apps.hacks[h.id];
        return (
          <div key={h.id} className="card ocard rv" style={cssVars({ '--ph': h.hue, '--d': i })}>
            <div className="nmeta"><span style={pill}><Cal s={11} /> {h.dates}</span><span style={pill}><Globe s={11} /> {h.place}</span></div>
            <h3>{h.title}</h3>
            <p className="desc">{h.desc}</p>
            <div className="meta">
              <span className="m"><Users s={11} /> teams of {h.teams}</span>
              <span className="m" style={{ color: 'var(--gold)', borderColor: 'rgba(198,134,66,.35)' }}><Coin s={11} /> {fmt(h.prize)} T$ prize pool</span>
            </div>
            {reg && <div className="enote good" style={{ margin: 0 }}>✓ Registered as <b>{reg.team}</b> · {reg.size} members · brief drops 48h before start</div>}
            <div className="foot">
              {reg ? (<>
                <span className="status st-done">Registered ✓</span>
                <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => unregister(h.id)}>Unregister</button>
              </>) : <button className="btn btn-gold btn-sm" onClick={() => register(h.id)}><Spark s={13} /> Register team</button>}
            </div>
          </div>
        );
      })}
    </div>
  </>);
}

/* ================= ACADEMY ================= */
function Academy() {
  const { S, update, toast, requireWallet, credit } = useStore();

  const enroll = (id: string) => requireWallet(() => {
    const c = COURSES.find((x) => x.id === id)!;
    update((s) => { s.courses[id] = { enrolled: true, done: 0 }; });
    sfx('tick');
    toast({ msg: <>Enrolled · <b>{c.title}</b> — finish to earn {c.reward} Toro$</>, type: 'success', icon: <Book s={15} /> });
  });
  const lesson = (id: string, btn: HTMLElement) => {
    const c = COURSES.find((x) => x.id === id)!, st = S.courses[id];
    if (!st || st.done >= c.lessons.length) return;
    const done = st.done + 1;
    update((s) => { s.courses[id].done = done; });
    if (done >= c.lessons.length) credit(c.reward, c.ig, `Completed “${c.title.slice(0, 30)}…”`, btn);
    else { sfx('tick'); toast({ msg: `Lesson ${done}/${c.lessons.length} ✓ · next: ${c.lessons[done]}`, type: 'success', dur: 3200 }); }
  };
  const drop = (id: string) => {
    const c = COURSES.find((x) => x.id === id)!, snap = clone(S.courses[id]);
    update((s) => { delete s.courses[id]; });
    toast({ msg: `Dropped “${c.title.slice(0, 30)}…”`, type: 'danger', action: { label: 'Undo', fn: () => update((s) => { s.courses[id] = snap; }) } });
  };

  return (<>
    <p className="mut rv" style={{ maxWidth: 660, marginBottom: 18, fontSize: 14.5 }}>
      <b style={{ color: 'var(--grn)' }}>ToroTeams Academy.</b> Take courses on blockchain development, community growth, and how to launch a Kickstarter-style raise on ToroNet. Finish a course to earn Toro$ and raise your Integrity Score.
    </p>
    <div className="opp-grid">
      {COURSES.map((c, i) => {
        const st = S.courses[c.id] || { done: 0, enrolled: false };
        const total = c.lessons.length;
        const pct = Math.round((st.done / total) * 100);
        const finished = st.done >= total;
        return (
          <div key={c.id} className="card ocard rv" style={cssVars({ '--ph': c.hue, '--d': i })}>
            <div className="nmeta"><span style={{ color: c.hue, fontWeight: 800, fontSize: 11, letterSpacing: '.1em', textTransform: 'uppercase' }}>{c.level}</span><span>{total} lessons · {c.mins} min</span></div>
            <h3>{c.title}</h3>
            {st.enrolled ? (<>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, marginBottom: 5 }}>
                  <span className="mut">{st.done}/{total} lessons</span><span className="mono" style={{ color: c.hue }}>{pct}%</span>
                </div>
                <div className="prog"><i style={{ width: `${pct}%` }} /></div>
              </div>
              {!finished
                ? <p className="desc" style={{ fontSize: 12 }}>Next: <b style={{ color: 'var(--text)' }}>{c.lessons[st.done]}</b></p>
                : <div className="enote good" style={{ margin: 0 }}>🎓 Completed — certificate in your wallet</div>}
            </>) : (
              <p className="desc">Earn <b className="tcoin">{fmt(c.reward)} Toro$</b> and <b style={{ color: 'var(--mint)' }}>+{c.ig} Integrity</b> on completion.</p>
            )}
            <div className="foot">
              {!st.enrolled ? <button className="btn btn-grow btn-sm" onClick={() => enroll(c.id)}><Book s={13} /> Enroll free</button>
                : !finished ? (<>
                  <button className="btn btn-grow btn-sm" onClick={(e) => lesson(c.id, e.currentTarget)}><Check s={12} /> Complete lesson {st.done + 1}</button>
                  <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => drop(c.id)}>Drop</button>
                </>) : (<>
                  <span className="tcoin"><Coin s={14} /> +{c.reward} earned</span>
                  <span className="ib" style={{ marginLeft: 'auto' }}><Shield s={11} /> +{c.ig}</span>
                </>)}
            </div>
          </div>
        );
      })}
    </div>
  </>);
}