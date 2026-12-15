import 'server-only';
import { z } from 'zod';
import type { ActivityType, ApplicationStatus, Tier } from '@/generated/prisma/client';
import { db } from './db';
import { conflict, forbidden, notFound } from './errors';
import { addIntegrity, addLedger, D, lockUser, type Tx } from './ledger';
import type { Viewer } from './session';

/*
  Ambassadors.
  - Apply: Integrity 40+, one profile per member. An admin accepts (you start as Champion) or rejects.
  - Activities: approved Ambassadors submit meetups, merchant onboardings and recruits with proof.
    Reward = count × rate, fixed at submission. An admin verifies (pays AMBASSADOR_REWARD,
    +2 Integrity) or rejects. You can cancel your own pending activity.
  - Promotion is automatic after each verified activity and never goes down:
    Country Lead at 10 verified + Integrity 65; Regional Ambassador at 25 verified + Integrity 80.
*/
export const MIN_INTEGRITY_TO_APPLY = 40;
const RATE: Record<ActivityType, number> = { MEETUP: 15, MERCHANT: 10, RECRUIT: 20 };
const INTEGRITY_PER_ACTIVITY = 2;
const TIER: Record<Tier, 'champion' | 'lead' | 'regional'> = { CHAMPION: 'champion', COUNTRY_LEAD: 'lead', REGIONAL: 'regional' };
const RANK: Record<Tier, number> = { CHAMPION: 1, COUNTRY_LEAD: 2, REGIONAL: 3 };
const STATUS: Record<ApplicationStatus, 'pending' | 'approved' | 'rejected' | 'none'> = {
  PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected', WITHDRAWN: 'none',
};
const lower = <T extends string>(s: T) => s.toLowerCase() as Lowercase<T>;

// ───────────────────────── read ─────────────────────────

export async function getAmbassador(viewer: Viewer | null) {
  const profile = viewer
    ? await db.ambassadorProfile.findUnique({
        where: { userId: viewer.id },
        include: { activities: { where: { status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' } } },
      })
    : null;
  const verified = profile?.activities.filter((a) => a.status === 'VERIFIED') ?? [];

  return {
    status: profile ? STATUS[profile.status] : ('none' as const),
    tier: profile?.status === 'APPROVED' && profile.tier ? TIER[profile.tier] : null,
    region: profile?.region ?? '',
    city: profile?.city ?? '',
    why: profile?.why ?? '',
    earned: verified.reduce((sum, a) => sum + a.reward.toNumber(), 0),
    verified: verified.length,
    onboarded: verified.filter((a) => a.type !== 'MEETUP').reduce((sum, a) => sum + a.count, 0),
    activities: (profile?.activities ?? []).map((a) => ({
      id: a.id, type: lower(a.type), count: a.count, city: a.city, note: a.note,
      reward: a.reward.toNumber(), status: lower(a.status), createdAt: a.createdAt,
    })),
    admin: viewer?.role === 'ADMIN' ? await adminQueue() : null,
  };
}
export type AmbDto = Awaited<ReturnType<typeof getAmbassador>>;

async function adminQueue() {
  const [apps, acts] = await Promise.all([
    db.ambassadorProfile.findMany({
      where: { status: 'PENDING' }, orderBy: { appliedAt: 'asc' },
      include: { user: { select: { name: true, handle: true, integrity: true } } },
    }),
    db.ambassadorActivity.findMany({
      where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' },
      include: { ambassador: { select: { user: { select: { name: true } } } } },
    }),
  ]);
  return {
    applications: apps.map((p) => ({ id: p.id, region: p.region, city: p.city, why: p.why, member: p.user })),
    activities: acts.map((a) => ({
      id: a.id, type: lower(a.type), count: a.count, city: a.city, note: a.note, reward: a.reward.toNumber(), member: a.ambassador.user.name,
    })),
  };
}

// ───────────────────────── write ─────────────────────────

const id = z.string().trim().min(1);
const schemas = {
  apply: z.object({
    region: z.string().trim().min(2).max(40),
    city: z.string().trim().min(2, 'tell us your city').max(40),
    why: z.string().trim().min(20, 'tell us what you are already building (20+ characters)').max(400),
  }),
  'activity-submit': z.object({
    type: z.enum(['meetup', 'merchant', 'recruit']),
    count: z.coerce.number().int().min(1).max(100),
    city: z.string().trim().min(2, 'add the city').max(40),
    note: z.string().trim().min(8, 'add a proof note (8+ characters)').max(500),
  }),
  'activity-cancel': z.object({ activityId: id }),
  // admin only
  'application-decide': z.object({ profileId: id, decision: z.enum(['accept', 'reject']) }),
  'activity-verify': z.object({ activityId: id, decision: z.enum(['approve', 'reject']) }),
} as const;
export type AmbAction = keyof typeof schemas;
export const isAmbAction = (a: string): a is AmbAction => a in schemas;

export async function runAmbassador(viewer: Viewer, action: AmbAction, raw: unknown) {
  const input = schemas[action].parse(raw) as Input; // each handler gets the shape its schema checked
  await db.$transaction(async (tx) => {
    await lockUser(tx, viewer.id);
    await ACTIONS[action](tx, viewer, input);
  });
  return getAmbassador(viewer);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- validated by the zod schema above
type Input = Record<string, any>;
type Handler = (tx: Tx, v: Viewer, i: Input) => Promise<void>;
const needAdmin = (v: Viewer) => { if (v.role !== 'ADMIN') throw forbidden('Only Toro Tribe admins can do this.'); };

const ACTIONS: Record<AmbAction, Handler> = {
  async apply(tx, v, { region, city, why }) {
    const me = await tx.user.findUniqueOrThrow({ where: { id: v.id }, select: { integrity: true } });
    if (me.integrity < MIN_INTEGRITY_TO_APPLY)
      throw forbidden(`Ambassadors start at Integrity ${MIN_INTEGRITY_TO_APPLY}+ — you’re at ${me.integrity}.`, 'integrity_too_low');
    const old = await tx.ambassadorProfile.findUnique({ where: { userId: v.id } });
    if (old && (old.status === 'PENDING' || old.status === 'APPROVED')) throw conflict('You already applied.', 'already_applied');
    const data = { region, city, why, status: 'PENDING' as const, tier: null, appliedAt: new Date(), approvedAt: null };
    if (old) await tx.ambassadorProfile.update({ where: { userId: v.id }, data });
    else await tx.ambassadorProfile.create({ data: { userId: v.id, ...data } });
  },

  async 'activity-submit'(tx, v, { type, count, city, note }) {
    const p = await tx.ambassadorProfile.findUnique({ where: { userId: v.id } });
    if (!p || p.status !== 'APPROVED') throw forbidden('Activities open once you are an approved Ambassador.', 'not_ambassador');
    const t = type.toUpperCase() as ActivityType;
    await tx.ambassadorActivity.create({ data: { ambassadorId: p.id, type: t, count, city, note, reward: D(count * RATE[t]) } });
  },

  async 'activity-cancel'(tx, v, { activityId }) {
    const a = await tx.ambassadorActivity.findUnique({ where: { id: activityId }, include: { ambassador: true } });
    if (!a || a.ambassador.userId !== v.id) throw notFound('Activity not found.');
    if (a.status !== 'PENDING') throw conflict('Only activities still being verified can be cancelled.', 'not_pending');
    await tx.ambassadorActivity.update({ where: { id: activityId }, data: { status: 'CANCELLED' } });
  },

  async 'application-decide'(tx, v, { profileId, decision }) {
    needAdmin(v);
    const p = await tx.ambassadorProfile.findUnique({ where: { id: profileId } });
    if (!p) throw notFound('Application not found.');
    if (p.status !== 'PENDING') throw conflict('This application was already decided.', 'decided');
    await tx.ambassadorProfile.update({
      where: { id: profileId },
      data: decision === 'accept' ? { status: 'APPROVED', tier: 'CHAMPION', approvedAt: new Date() } : { status: 'REJECTED' },
    });
  },

  async 'activity-verify'(tx, v, { activityId, decision }) {
    needAdmin(v);
    const a = await tx.ambassadorActivity.findUnique({ where: { id: activityId }, include: { ambassador: true } });
    if (!a) throw notFound('Activity not found.');
    if (a.status !== 'PENDING') throw conflict('This activity was already reviewed.', 'not_pending');
    if (decision === 'reject') { await tx.ambassadorActivity.update({ where: { id: activityId }, data: { status: 'REJECTED' } }); return; }

    const uid = a.ambassador.userId;
    await tx.ambassadorActivity.update({ where: { id: activityId }, data: { status: 'VERIFIED', verifiedAt: new Date() } });
    await addLedger(tx, { userId: uid, amount: a.reward, type: 'AMBASSADOR_REWARD', refType: 'AmbassadorActivity', refId: a.id, note: `${a.count}× ${a.type.toLowerCase()} · ${a.city}` });
    const integrity = await addIntegrity(tx, uid, INTEGRITY_PER_ACTIVITY, 'AMBASSADOR_ACTIVITY', a.id);

    // automatic promotion (never down)
    const count = await tx.ambassadorActivity.count({ where: { ambassadorId: a.ambassadorId, status: 'VERIFIED' } });
    const earnedTier: Tier = count >= 25 && integrity >= 80 ? 'REGIONAL' : count >= 10 && integrity >= 65 ? 'COUNTRY_LEAD' : 'CHAMPION';
    const current = a.ambassador.tier ?? 'CHAMPION';
    if (RANK[earnedTier] > RANK[current]) await tx.ambassadorProfile.update({ where: { id: a.ambassadorId }, data: { tier: earnedTier } });
  },
};