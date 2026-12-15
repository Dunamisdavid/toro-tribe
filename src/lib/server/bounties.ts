import 'server-only';
import { z } from 'zod';
import type { BountyStatus, Category, Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { badRequest, conflict, forbidden, notFound } from './errors';
import { addIntegrity, addLedger, balanceOf, D, lockBounty, lockUser, type Tx } from './ledger';
import type { Viewer } from './session';

/*
  Bounty rules (the same rules the prototype used):
  - Posting locks the full reward in escrow (ESCROW_LOCK). Raising the reward locks more,
    lowering it refunds the difference, cancelling refunds everything (ESCROW_REFUND).
  - Only OPEN bounties can be edited or cancelled.
  - Claim needs Integrity >= minIntegrity. Builders can't claim their own bounties.
  - Approve releases escrow to the claimer (BOUNTY_PAYOUT), +4 Integrity to the claimer
    and +2 to the builder. "Request changes" sends it back to the claimer.
*/
const INTEGRITY_ON_DELIVERY = 4;
const INTEGRITY_FOR_BUILDER = 2;
const MAX_REWARD = 1_000_000;

// ───────────────────────── input shapes ─────────────────────────

const CATEGORIES = ['Tech', 'Creative', 'Content', 'Language', 'Field', 'Community'] as const;
const STATUSES = ['open', 'claimed', 'review', 'done', 'cancelled'] as const;

const reward = z.coerce.number().positive('must be more than 0').max(MAX_REWARD).multipleOf(0.01, 'max 2 decimals');

const bountyFields = z.object({
  title: z.string().trim().min(8, 'at least 8 characters').max(90),
  description: z.string().trim().min(20, 'at least 20 characters').max(600),
  terms: z.array(z.string().trim().min(3).max(160)).min(1, 'add at least one term').max(8),
  category: z.enum(CATEGORIES),
  reward,
  minIntegrity: z.coerce.number().int().min(0).max(100),
  projectId: z.string().trim().min(1),
});
// minIntegrity defaults to 0 only when posting; an edit leaves fields it doesn't send untouched
export const createBountySchema = bountyFields.extend({ minIntegrity: bountyFields.shape.minIntegrity.default(0) });
export const updateBountySchema = bountyFields.partial();

export const listQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  project: z.string().optional(),
  cat: z.enum(CATEGORIES).optional(),
  status: z.string().optional(), // comma list, e.g. "open,claimed"
  sort: z.enum(['new', 'reward', 'minint']).default('new'),
  elig: z.enum(['true', 'false']).optional(), // only bounties I can claim
  mine: z.enum(['posted', 'claimed', 'watching']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
});

export const deliverSchema = z.object({
  note: z.string().trim().min(10, 'describe your delivery against the terms (10+ characters)').max(2000),
  proofUrl: z.url('must be a valid link').max(500).optional().or(z.literal('').transform(() => undefined)),
});

export const reviewSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve'), note: z.string().trim().max(300).optional(), rating: z.coerce.number().int().min(1).max(5).optional() }),
  z.object({ decision: z.literal('changes'), note: z.string().trim().min(5, 'tell the claimer what to change').max(600) }),
]);

// ───────────────────────── output shape ─────────────────────────

const bountyInclude = {
  project: { select: { id: true, name: true, tag: true, hue: true } },
  builder: { select: { id: true, name: true, handle: true, integrity: true } },
  claimer: { select: { id: true, name: true, handle: true, integrity: true } },
  escrow: { select: { amount: true, status: true } },
  deliveries: { orderBy: { submittedAt: 'desc' }, take: 1 },
  _count: { select: { watches: true } },
} satisfies Prisma.BountyInclude;

type BountyRow = Prisma.BountyGetPayload<{ include: typeof bountyInclude }>;

function toDto(b: BountyRow, viewer: Viewer | null, watching: Set<string>) {
  const d = b.deliveries[0] ?? null;
  const isBuilder = viewer?.id === b.builderId;
  const isClaimer = !!viewer && viewer.id === b.claimerId;
  const status = b.status.toLowerCase() as (typeof STATUSES)[number];
  const lockedReason = !viewer ? 'connect' : isBuilder ? 'own' : viewer.integrity < b.minIntegrity ? 'integrity' : null;
  return {
    id: b.id,
    title: b.title,
    description: b.description,
    terms: b.terms,
    category: b.category,
    reward: b.reward.toNumber(),
    minIntegrity: b.minIntegrity,
    status,
    project: b.project,
    builder: b.builder,
    claimer: b.claimer,
    escrow: b.escrow ? { amount: b.escrow.amount.toNumber(), status: b.escrow.status.toLowerCase() } : null,
    // the claimer and builder see the delivery; everyone sees the review quote once it's done
    delivery: d && (isBuilder || isClaimer)
      ? { id: d.id, note: d.note, proofUrl: d.proofUrl, decision: d.decision.toLowerCase(), reviewNote: d.reviewNote, submittedAt: d.submittedAt }
      : null,
    review: status === 'done' ? d?.reviewNote ?? null : null,
    watchers: b._count.watches,
    createdAt: b.createdAt,
    claimedAt: b.claimedAt,
    completedAt: b.completedAt,
    you: {
      isBuilder,
      isClaimer,
      watching: watching.has(b.id),
      canClaim: status === 'open' && lockedReason === null,
      lockedReason: status === 'open' ? lockedReason : null,
    },
  };
}
export type BountyDto = ReturnType<typeof toDto>;

async function watchSet(viewer: Viewer | null, ids: string[]) {
  if (!viewer || !ids.length) return new Set<string>();
  const rows = await db.watch.findMany({ where: { userId: viewer.id, bountyId: { in: ids } }, select: { bountyId: true } });
  return new Set(rows.map((r) => r.bountyId));
}

async function load(id: string, viewer: Viewer | null) {
  const b = await db.bounty.findUnique({ where: { id }, include: bountyInclude });
  if (!b) throw notFound('Bounty not found.');
  return toDto(b, viewer, await watchSet(viewer, [id]));
}

// ───────────────────────── reads ─────────────────────────

export async function listBounties(viewer: Viewer | null, raw: Record<string, string>) {
  const q = listQuerySchema.parse(raw);
  const statuses = (q.status ? q.status.split(',') : ['open', 'claimed', 'review', 'done'])
    .filter((s): s is (typeof STATUSES)[number] => (STATUSES as readonly string[]).includes(s))
    .map((s) => s.toUpperCase() as BountyStatus);

  const where: Prisma.BountyWhereInput = { status: { in: statuses } };
  if (q.q) where.OR = [{ title: { contains: q.q, mode: 'insensitive' } }, { description: { contains: q.q, mode: 'insensitive' } }];
  if (q.project && q.project !== 'all') where.projectId = q.project;
  if (q.cat) where.category = q.cat as Category;
  if (q.elig === 'true' && viewer) Object.assign(where, { minIntegrity: { lte: viewer.integrity }, NOT: { builderId: viewer.id } });
  if (q.mine && viewer) {
    if (q.mine === 'posted') where.builderId = viewer.id;
    if (q.mine === 'claimed') where.claimerId = viewer.id;
    if (q.mine === 'watching') where.watches = { some: { userId: viewer.id } };
  }

  const orderBy: Prisma.BountyOrderByWithRelationInput[] =
    q.sort === 'reward' ? [{ reward: 'desc' }, { id: 'asc' }]
      : q.sort === 'minint' ? [{ minIntegrity: 'asc' }, { id: 'asc' }]
        : [{ createdAt: 'desc' }, { id: 'asc' }];

  const rows = await db.bounty.findMany({
    where, orderBy, include: bountyInclude, take: q.limit + 1,
    ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, q.limit);
  const watching = await watchSet(viewer, page.map((b) => b.id));
  return { items: page.map((b) => toDto(b, viewer, watching)), nextCursor: rows.length > q.limit ? page[page.length - 1].id : null };
}

export const getBounty = (viewer: Viewer | null, id: string) => load(id, viewer);

// ───────────────────────── writes ─────────────────────────

async function mustHaveBalance(tx: Tx, userId: string, need: Prisma.Decimal) {
  const bal = await balanceOf(tx, userId);
  if (bal.lt(need)) throw conflict(`Not enough Toro$: you need ${need.toFixed(2)} and have ${bal.toFixed(2)}.`, 'insufficient_funds');
}

export async function postBounty(viewer: Viewer, input: unknown) {
  const data = createBountySchema.parse(input);
  const project = await db.project.findUnique({ where: { id: data.projectId }, select: { id: true } });
  if (!project) throw badRequest('Unknown project.', 'unknown_project');
  const amount = D(data.reward);

  const id = await db.$transaction(async (tx) => {
    await lockUser(tx, viewer.id);
    await mustHaveBalance(tx, viewer.id, amount);
    const b = await tx.bounty.create({
      data: {
        title: data.title, description: data.description, terms: data.terms, category: data.category as Category,
        reward: amount, minIntegrity: data.minIntegrity, projectId: data.projectId, builderId: viewer.id,
        escrow: { create: { amount, status: 'LOCKED' } },
      },
    });
    await addLedger(tx, { userId: viewer.id, amount: amount.neg(), type: 'ESCROW_LOCK', refType: 'Bounty', refId: b.id, note: 'Reward locked in escrow' });
    return b.id;
  });
  return load(id, viewer);
}

export async function updateBounty(viewer: Viewer, id: string, input: unknown) {
  const data = updateBountySchema.parse(input);
  if (data.projectId && !(await db.project.findUnique({ where: { id: data.projectId }, select: { id: true } })))
    throw badRequest('Unknown project.', 'unknown_project');

  await db.$transaction(async (tx) => {
    await lockBounty(tx, id);
    const b = await tx.bounty.findUnique({ where: { id }, include: { escrow: true } });
    if (!b) throw notFound('Bounty not found.');
    if (b.builderId !== viewer.id) throw forbidden('Only the Builder who posted this bounty can edit it.');
    if (b.status !== 'OPEN') throw conflict('Only open bounties can be edited.', 'not_open');

    if (data.reward !== undefined) {
      const next = D(data.reward);
      const diff = next.minus(b.reward);
      if (!diff.isZero()) {
        await lockUser(tx, viewer.id);
        if (diff.gt(0)) {
          await mustHaveBalance(tx, viewer.id, diff);
          await addLedger(tx, { userId: viewer.id, amount: diff.neg(), type: 'ESCROW_LOCK', refType: 'Bounty', refId: id, note: 'Reward raised' });
        } else {
          await addLedger(tx, { userId: viewer.id, amount: diff.neg(), type: 'ESCROW_REFUND', refType: 'Bounty', refId: id, note: 'Reward lowered' });
        }
        await tx.escrow.update({ where: { bountyId: id }, data: { amount: next } });
      }
    }
    await tx.bounty.update({
      where: { id },
      data: {
        title: data.title, description: data.description, terms: data.terms, category: data.category as Category | undefined,
        reward: data.reward !== undefined ? D(data.reward) : undefined, minIntegrity: data.minIntegrity, projectId: data.projectId,
      },
    });
  });
  return load(id, viewer);
}

export async function cancelBounty(viewer: Viewer, id: string) {
  await db.$transaction(async (tx) => {
    await lockBounty(tx, id);
    const b = await tx.bounty.findUnique({ where: { id }, include: { escrow: true } });
    if (!b) throw notFound('Bounty not found.');
    if (b.builderId !== viewer.id) throw forbidden('Only the Builder who posted this bounty can cancel it.');
    if (b.status !== 'OPEN') throw conflict('Only open bounties can be cancelled. Once claimed, review the delivery instead.', 'not_open');

    await tx.bounty.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
    if (b.escrow && b.escrow.status === 'LOCKED') {
      await tx.escrow.update({ where: { bountyId: id }, data: { status: 'REFUNDED', settledAt: new Date() } });
      await addLedger(tx, { userId: b.builderId, amount: b.escrow.amount, type: 'ESCROW_REFUND', refType: 'Bounty', refId: id, note: 'Bounty cancelled' });
    }
  });
  return load(id, viewer);
}

export async function claimBounty(viewer: Viewer, id: string) {
  await db.$transaction(async (tx) => {
    await lockBounty(tx, id);
    const b = await tx.bounty.findUnique({ where: { id } });
    if (!b) throw notFound('Bounty not found.');
    if (b.builderId === viewer.id) throw forbidden('You can’t claim your own bounty.', 'own_bounty');
    if (b.status !== 'OPEN') throw conflict('Someone already claimed this bounty.', 'not_open');
    const me = await tx.user.findUniqueOrThrow({ where: { id: viewer.id }, select: { integrity: true } });
    if (me.integrity < b.minIntegrity)
      throw forbidden(`Needs Integrity ${b.minIntegrity}+ — you’re at ${me.integrity}.`, 'integrity_too_low');
    await tx.bounty.update({ where: { id }, data: { status: 'CLAIMED', claimerId: viewer.id, claimedAt: new Date() } });
  });
  return load(id, viewer);
}

export async function unclaimBounty(viewer: Viewer, id: string) {
  await db.$transaction(async (tx) => {
    await lockBounty(tx, id);
    const b = await tx.bounty.findUnique({ where: { id } });
    if (!b) throw notFound('Bounty not found.');
    if (b.claimerId !== viewer.id) throw forbidden('You haven’t claimed this bounty.');
    if (b.status !== 'CLAIMED') throw conflict('You can only release a bounty you’re still working on.', 'not_claimed');
    await tx.bounty.update({ where: { id }, data: { status: 'OPEN', claimerId: null, claimedAt: null } });
  });
  return load(id, viewer);
}

export async function deliverBounty(viewer: Viewer, id: string, input: unknown) {
  const data = deliverSchema.parse(input);
  await db.$transaction(async (tx) => {
    await lockBounty(tx, id);
    const b = await tx.bounty.findUnique({ where: { id } });
    if (!b) throw notFound('Bounty not found.');
    if (b.claimerId !== viewer.id) throw forbidden('Only the member who claimed this bounty can deliver it.');
    if (b.status !== 'CLAIMED') throw conflict('This bounty isn’t waiting for a delivery.', 'not_claimed');
    await tx.delivery.create({ data: { bountyId: id, userId: viewer.id, note: data.note, proofUrl: data.proofUrl } });
    await tx.bounty.update({ where: { id }, data: { status: 'REVIEW' } });
  });
  return load(id, viewer);
}

export async function reviewBounty(viewer: Viewer, id: string, input: unknown) {
  const data = reviewSchema.parse(input);
  await db.$transaction(async (tx) => {
    await lockBounty(tx, id);
    const b = await tx.bounty.findUnique({
      where: { id },
      include: { escrow: true, deliveries: { orderBy: { submittedAt: 'desc' }, take: 1 } },
    });
    if (!b) throw notFound('Bounty not found.');
    if (b.builderId !== viewer.id) throw forbidden('Only the Builder who posted this bounty can review it.');
    if (b.status !== 'REVIEW' || !b.claimerId) throw conflict('There’s no delivery waiting for review.', 'not_in_review');
    const delivery = b.deliveries[0];
    if (!delivery) throw conflict('There’s no delivery waiting for review.', 'not_in_review');
    const now = new Date();

    if (data.decision === 'changes') {
      await tx.delivery.update({ where: { id: delivery.id }, data: { decision: 'CHANGES_REQUESTED', reviewNote: data.note, reviewedAt: now } });
      await tx.bounty.update({ where: { id }, data: { status: 'CLAIMED' } });
      return;
    }

    if (!b.escrow || b.escrow.status !== 'LOCKED') throw conflict('This bounty’s escrow is not locked.', 'escrow_state');
    await tx.delivery.update({
      where: { id: delivery.id },
      data: { decision: 'APPROVED', reviewNote: data.note || 'Paid on approval — terms met in full.', rating: data.rating, reviewedAt: now },
    });
    await tx.bounty.update({ where: { id }, data: { status: 'DONE', completedAt: now } });
    await tx.escrow.update({ where: { bountyId: id }, data: { status: 'RELEASED', settledAt: now } });
    await addLedger(tx, { userId: b.claimerId, amount: b.escrow.amount, type: 'BOUNTY_PAYOUT', refType: 'Bounty', refId: id, note: b.title });
    await addIntegrity(tx, b.claimerId, INTEGRITY_ON_DELIVERY, 'BOUNTY_DELIVERED', id);
    await addIntegrity(tx, b.builderId, INTEGRITY_FOR_BUILDER, 'BOUNTY_APPROVED_AS_BUILDER', id);
  });
  return load(id, viewer);
}

export async function setWatch(viewer: Viewer, id: string, on: boolean) {
  if (!(await db.bounty.findUnique({ where: { id }, select: { id: true } }))) throw notFound('Bounty not found.');
  if (on) await db.watch.upsert({ where: { userId_bountyId: { userId: viewer.id, bountyId: id } }, create: { userId: viewer.id, bountyId: id }, update: {} });
  else await db.watch.deleteMany({ where: { userId: viewer.id, bountyId: id } });
  return { watching: on };
}