'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Arrow, Coin, Flag, Hammer, Plus, Shield, WalletIcon } from '@/components/icons';
import { cssVars } from '@/components/ui';
import { FAQ } from '@/lib/data';


/* Chevron icon (only used here) */
const ChevD = ({ s = 15 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9.5 6 6 6-6" /></svg>
);

const STEPS: [string, string][] = [
  ['Connect your ToroNet Wallet', 'Verify your identity. Your wallet carries your Toro$ balance and starts your Integrity Score — the ultimate badge of trust.'],
  ['Claim a bounty — or post one', 'Aspirers claim tasks that match their Integrity. Builders lock the reward in ToroTeams escrow.'],
  ['Deliver & Build Integrity', 'Submit proof. The Builder reviews against the locked terms. On approval, escrow releases automatically.'],
  ['Earn Toro$ toward your Aspirations', 'Every verified delivery pays Toro$ and raises your Integrity Score, unlocking higher-paying bounties and Ambassador status.'],
];

const ROLES: [string, string, ReactNode, string][] = [
  ['Aspirer', '#C68642', <Coin key="c" s={17} />, 'Earn by doing. Translate, design, onboard, audit — real tasks, real Toro$, real growth.'],
  ['Builder', '#CA9052', <Hammer key="h" s={17} />, 'Post bounties for your project. Escrow the reward, set a minimum Integrity, get trusted work.'],
  ['Fulfiller', '#C78A48', <WalletIcon key="w" s={17} />, 'Get work done through the community — merchants, co-ops and teams who need things shipped.'],
  ['Ambassador', '#CC955A', <Flag key="f" s={17} />, 'Grow the Toronet Ecosystem. Host meetups, onboard Fulfillers, recruit Aspirers — earn per verified impact.'],
];

const GLOSSARY: [string, string][] = [
  ['Toro$', 'The community work token. Earned by verified delivery, spent on aspirations.'],
  ['Integrity Score', '0–100 trust metric built from on-time delivery, Builder reviews and wallet verification.'],
  ['Escrow', 'Toro$ locked by the Builder before work begins; releases on approval or refunds on cancel.'],
  ['Bounty', 'A scoped task with clear terms and a fixed Toro$ reward.'],
  ['Aspirations Economy', 'An economy where doing real work funds real dreams.'],
  ['Toronet', 'Toronet is the Open Fintech Platform for your aspirations.'],
];

/* The open FAQ item survives leaving and coming back, like the prototype. */
let rememberedOpen = 0;

export default function GuidePage() {
  const [open, setOpenState] = useState(rememberedOpen);
  const toggle = (i: number) => setOpenState((o) => (rememberedOpen = o === i ? -1 : i));

  return (
    <div className="wrap">
      <div className="page-head">
        <div className="kicker">How it Works &amp; FAQ · guide for new users</div>
        <h1>Four steps to your <span className="grad-gold">first Toro$.</span></h1>
        <p className="sub">ToroTeams is a Work &amp; Funding Engine for the ToroNet community. Here&apos;s the whole loop, honestly explained.</p>
      </div>

      <div className="steps">
        {STEPS.map(([t, d], i) => (
          <div key={t} className="card step rv" style={cssVars({ '--d': i })}><span className="n">{i + 1}</span><h3>{t}</h3><p>{d}</p></div>
        ))}
      </div>

      <div className="sect-head rv"><div><div className="kicker" style={cssVars({ '--acc': 'var(--cyan)' })}>The versatile community</div><h2 style={{ fontSize: 21 }}>Who you can be here</h2></div></div>
      <div className="roles">
        {ROLES.map(([t, h, ic, d], i) => (
          <div key={t} className="card role rv" style={cssVars({ '--ph': h, '--d': i })}><span className="ic">{ic}</span><h3>{t}</h3><p>{d}</p></div>
        ))}
      </div>

      <div className="sect-head rv"><div><div className="kicker" style={cssVars({ '--acc': 'var(--gold)' })}>FAQ</div><h2 style={{ fontSize: 21 }}>Asked, answered</h2></div></div>
      <div className="faq">
        {FAQ.map((f, i) => (
          <div key={i} className={`acc ${open === i ? 'open' : ''} rv`} style={cssVars({ '--d': i })}>
            <button className="acc-q" aria-expanded={open === i} onClick={() => toggle(i)}>
              <span className="qn">Q{i + 1}</span>{f.q}<span className="chev"><ChevD /></span>
            </button>
            <div className="acc-body"><div><p>{f.a}</p></div></div>
          </div>
        ))}
      </div>

      <div className="safety card rv">
        <span className="ic"><Shield s={20} /></span>
        <div>
          <h3>The Voice &amp; Safety Box</h3>
          <p><b>Remember: ToroNet doesn&apos;t lend, grant or guarantee.</b> It enables everyone of them to come together around your aspiration. Bounties are work-for-reward agreements — never investment products. If anyone promises guaranteed returns in ToroNet&apos;s name, it isn&apos;t us.</p>
        </div>
      </div>

      <div className="sect-head rv"><div><div className="kicker" style={cssVars({ '--acc': 'var(--mint)' })}>Glossary</div><h2 style={{ fontSize: 21 }}>Speak the language</h2></div></div>
      <div className="gloss rv">
        {GLOSSARY.map(([t, d]) => <div key={t} className="gl"><b>{t}</b><span>{d}</span></div>)}
      </div>

      <section className="cta-band" style={{ paddingBottom: 30 }}>
        <h2 className="rv" style={{ fontSize: 'clamp(22px,3vw,32px)' }}>Ready? <span className="grad-gold">Start earning.</span></h2>
        <div className="hctas rv" style={cssVars({ '--d': 1 })}>
          <Link className="btn btn-gold btn-lg" href="/bounties">Explore Bounties <Arrow s={15} /></Link>
          <Link className="btn btn-ghost btn-lg" href="/post"><Plus s={14} /> Post a Bounty</Link>
        </div>
      </section>
    </div>
  );
}