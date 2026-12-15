import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import type { IntegrityReason, LedgerType } from '@/generated/prisma/client';
import { db } from './db';

/*
  Money and trust helpers. Balances are never stored: a balance is the sum of the user's
  LedgerEntry rows. Always call lockUser() inside the transaction before checking a balance
  you are about to spend, so two requests can't spend the same Toro$ twice.
*/
export type Tx = Prisma.TransactionClient;
type DecimalValue = Prisma.Decimal | number | string;
export const D = (n: DecimalValue) => new Prisma.Decimal(n);

export const EARNING_TYPES: LedgerType[] = ['BOUNTY_PAYOUT', 'COURSE_REWARD', 'MILESTONE_GRANT', 'AMBASSADOR_REWARD', 'HACKATHON_PRIZE'];

/** Row-locks the user until the transaction ends. */
export async function lockUser(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
}

/** Row-locks the bounty until the transaction ends. */
export async function lockBounty(tx: Tx, bountyId: string) {
  await tx.$queryRaw`SELECT id FROM "Bounty" WHERE id = ${bountyId} FOR UPDATE`;
}

export async function balanceOf(tx: Tx | typeof db, userId: string) {
  const r = await tx.ledgerEntry.aggregate({ where: { userId }, _sum: { amount: true } });
  return r._sum.amount ?? D(0);
}

export async function earnedBy(tx: Tx | typeof db, userId: string) {
  const r = await tx.ledgerEntry.aggregate({ where: { userId, type: { in: EARNING_TYPES } }, _sum: { amount: true } });
  return r._sum.amount ?? D(0);
}

export async function addLedger(
  tx: Tx,
  e: { userId: string; amount: DecimalValue; type: LedgerType; refType?: string; refId?: string; note?: string },
) {
  return tx.ledgerEntry.create({ data: { ...e, amount: D(e.amount) } });
}

/** Changes Integrity (kept between 0 and 100) and logs why. Returns the new score. */
export async function addIntegrity(tx: Tx, userId: string, delta: number, reason: IntegrityReason, refId?: string) {
  const u = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { integrity: true } });
  const next = Math.max(0, Math.min(100, u.integrity + delta));
  const real = next - u.integrity;
  if (real !== 0) {
    await tx.integrityEvent.create({ data: { userId, delta: real, reason, refId } });
    await tx.user.update({ where: { id: userId }, data: { integrity: next } });
  }
  return next;
}