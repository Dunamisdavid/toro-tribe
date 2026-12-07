'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Arrow, Flag } from '@/components/icons';
import { cssVars } from '@/components/ui';
import { ambassadorDraft, resetAmbassadorDraft } from '@/lib/ambassadorDraft';
import { sfx } from '@/lib/fx';
import { useStore } from '@/lib/store';
import { now } from '@/lib/utils';

/*
  Ambassador application · step 2.
  The full registration form goes here once the form link is shared.
  For now it shows the step 1 answers and submits the application.
*/
export default function AmbassadorApplyPage() {
  const { S, update, toast, requireWallet } = useStore();
  const router = useRouter();
  const d = ambassadorDraft;
  const hasStep1 = !!d.city && !!d.why;

  const submit = () => requireWallet(() => {
    update((s) => { Object.assign(s.ambassador, { status: 'pending', dueAt: now() + 8000, region: d.region, city: d.city, why: d.why }); });
    resetAmbassadorDraft();
    sfx('tick');
    toast({ msg: 'Application submitted — the circle is reviewing', type: 'info', icon: <Flag s={15} /> });
    router.push('/ambassadors');
  });

  if (S.ambassador.status !== 'none')
    return (
      <div className="wrap page-head">
        <h1>You&apos;ve already applied.</h1>
        <Link className="btn btn-gold" href="/ambassadors" style={{ marginTop: 16 }}>Go to Ambassadors <Arrow s={13} /></Link>
      </div>
    );

  return (
    <div className="wrap">
      <div className="page-head">
        <div className="kicker" style={cssVars({ '--acc': 'var(--mag)' })}>Ambassadors · Application · Step 2 of 2</div>
        <h1>Tell us <span className="grad-mag">more about you.</span></h1>
        <p className="sub">A few more details and your application goes to the community circle for review.</p>
      </div>

      {!hasStep1 ? (
        <div className="card panel" style={{ maxWidth: 620 }}>
          <p className="mut">Start with step 1 — your region, city and what you&apos;re already building.</p>
          <Link className="btn btn-gold" href="/ambassadors" style={{ marginTop: 14 }}>Go to step 1 <Arrow s={13} /></Link>
        </div>
      ) : (
        <div className="card panel" style={{ maxWidth: 620 }}>
          <h3><Flag s={16} /> Step 1 · your answers</h3>
          <div className="erow"><span className="k">Region</span><span className="v">{d.region}</span></div>
          <div className="erow"><span className="k">City</span><span className="v">{d.city}</span></div>
          <p className="mut" style={{ fontSize: 13, marginTop: 10 }}>“{d.why}”</p>

          {/* ↓ The rest of the registration form will be built here from the form link. */}
          <div className="enote" style={{ marginTop: 16 }}>The full registration form is coming soon.</div>

          <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
            <Link className="btn btn-ghost" href="/ambassadors">Back</Link>
            <button className="btn btn-gold" onClick={submit}><Flag s={13} /> Submit application</button>
          </div>
        </div>
      )}
      <div style={{ height: 30 }} />
    </div>
  );
}