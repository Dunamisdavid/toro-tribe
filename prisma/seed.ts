/*
  Seeds the database with the same demo data the prototype uses
  (projects, 14 bounties, 47 ranked members, courses, mentors, hackathons, news).
  Run with:  npx prisma db seed
  Safe to re-run: it wipes the demo tables first.
*/
import 'dotenv/config';
import { PrismaClient, type Tier, type Category } from '../src/generated/prisma/client';
import { COURSES, HACKS, MENTORS, NEWS, P, seed } from '../src/lib/data';
import { makePgAdapter, transactionOptions } from '../src/lib/server/pgAdapter';

const db = new PrismaClient({ adapter: makePgAdapter(), transactionOptions });
const TIER: Record<string, Tier> = { champion: 'CHAMPION', lead: 'COUNTRY_LEAD', regional: 'REGIONAL' };
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
let walletN = 0;
const fakeWallet = () => '0x' + (++walletN).toString(16).padStart(40, '0'); // placeholder until ToroNet sign-in (phase 3)

async function main() {
  const demo = seed();

  // wipe (children first)
  await db.$transaction([
    db.newsRead.deleteMany(), db.newsletterSubscriber.deleteMany(), db.newsPost.deleteMany(),
    db.ambassadorActivity.deleteMany(), db.ambassadorProfile.deleteMany(),
    db.milestone.deleteMany(), db.incubatorApplication.deleteMany(),
    db.hackathonTeam.deleteMany(), db.hackathon.deleteMany(),
    db.mentorBooking.deleteMany(), db.mentor.deleteMany(),
    db.enrollment.deleteMany(), db.course.deleteMany(),
    db.watch.deleteMany(), db.savedView.deleteMany(), db.delivery.deleteMany(), db.escrow.deleteMany(), db.bounty.deleteMany(),
    db.ledgerEntry.deleteMany(), db.integrityEvent.deleteMany(), db.user.deleteMany(), db.project.deleteMany(),
  ]);

  // projects
  await db.project.createMany({ data: Object.entries(P).map(([id, p]) => ({ id, name: p.name, tag: p.tag, hue: p.hue })) });

  // the demo user (you)
  const w = demo.wallet;
  const you = await db.user.create({
    data: { walletAddress: fakeWallet(), name: w.name, handle: w.handle, region: w.region, integrity: w.integrity, walletVerified: w.verified, projectId: 'community' },
  });
  await db.ledgerEntry.create({ data: { userId: you.id, amount: w.balance, type: 'DEPOSIT', note: 'Demo starting balance' } });
  await db.integrityEvent.create({ data: { userId: you.id, delta: w.integrity, reason: 'ADJUSTMENT' } });
  await db.savedView.createMany({
    data: demo.savedViews.map((v, i) => ({ userId: you.id, name: v.name, position: i, filters: { q: v.q, project: v.project, cat: v.cat, sort: v.sort, elig: v.elig } })),
  });

  // ranked members (+ ambassador profiles for those with a tier)
  for (const m of demo.members) {
    const u = await db.user.create({
      data: { walletAddress: fakeWallet(), name: m.name, handle: m.handle, region: m.region, integrity: m.integrity, walletVerified: true, projectId: m.project },
    });
    await db.ledgerEntry.create({ data: { userId: u.id, amount: m.earned, type: 'ADJUSTMENT', note: 'Imported earnings history' } });
    await db.integrityEvent.create({ data: { userId: u.id, delta: m.integrity, reason: 'ADJUSTMENT' } });
    if (m.tier)
      await db.ambassadorProfile.create({
        data: { userId: u.id, status: 'APPROVED', tier: TIER[m.tier], region: m.region, city: m.region, why: 'Founding ambassador', approvedAt: new Date() },
      });
  }

  // builders (organisations and people who post bounties)
  const builders = new Map<string, string>();
  for (const b of demo.bounties) {
    if (builders.has(b.builder.name)) continue;
    const u = await db.user.create({
      data: { walletAddress: fakeWallet(), name: b.builder.name, handle: '@' + slug(b.builder.name), integrity: b.builder.integrity, walletVerified: true, projectId: b.project },
    });
    await db.integrityEvent.create({ data: { userId: u.id, delta: b.builder.integrity, reason: 'ADJUSTMENT' } });
    builders.set(b.builder.name, u.id);
  }

  // bounties: builder deposits the reward, then it is locked in escrow (balances net to zero)
  for (const b of demo.bounties) {
    const builderId = builders.get(b.builder.name)!;
    const bounty = await db.bounty.create({
      data: {
        title: b.title, description: b.desc, terms: b.terms, category: b.cat as Category, reward: b.reward, minIntegrity: b.minInt,
        status: 'OPEN', projectId: b.project, builderId, createdAt: new Date(b.createdAt),
        escrow: { create: { amount: b.reward, status: 'LOCKED', lockedAt: new Date(b.createdAt) } },
      },
    });
    await db.ledgerEntry.createMany({
      data: [
        { userId: builderId, amount: b.reward, type: 'DEPOSIT', refType: 'Bounty', refId: bounty.id, note: 'Funding for escrow' },
        { userId: builderId, amount: -b.reward, type: 'ESCROW_LOCK', refType: 'Bounty', refId: bounty.id },
      ],
    });
  }

  // learn
  await db.course.createMany({
    data: COURSES.map((c) => ({ id: c.id, title: c.title, level: c.level, minutes: c.mins, reward: c.reward, integrityBoost: c.ig, hue: c.hue, lessons: c.lessons })),
  });
  await db.mentor.createMany({
    data: MENTORS.map((m) => ({ id: m.id, name: m.name, role: m.role, region: m.region, expertise: m.expertise, slots: m.slots, sessionDate: m.date, projectId: m.project })),
  });
  await db.hackathon.createMany({
    data: HACKS.map((h) => ({ id: h.id, title: h.title, dates: h.dates, place: h.place, prize: h.prize, teamSize: h.teams, description: h.desc, hue: h.hue })),
  });

  // news
  await db.newsPost.createMany({
    data: NEWS.map((n) => ({ id: n.id, projectId: n.project, title: n.title, dek: n.dek, author: n.author, quote: n.quote, body: n.body, minutes: n.mins, publishedAt: new Date(n.date) })),
  });

  const counts = await Promise.all([db.user.count(), db.bounty.count(), db.ledgerEntry.count(), db.course.count(), db.newsPost.count()]);
  console.log(`Seeded: ${counts[0]} users · ${counts[1]} bounties · ${counts[2]} ledger entries · ${counts[3]} courses · ${counts[4]} news posts`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());