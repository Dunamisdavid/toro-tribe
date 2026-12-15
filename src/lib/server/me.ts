import 'server-only';
import { db } from './db';
import { notFound } from './errors';
import { balanceOf, earnedBy } from './ledger';
import type { Viewer } from './session';

/** The signed-in member's wallet card: profile, Toro$ balance, earnings, rank, Toro$ in escrow. */
export async function getMe(viewer: Viewer) {
  const u = await db.user.findUnique({
    where: { id: viewer.id },
    select: { id: true, name: true, handle: true, walletAddress: true, region: true, integrity: true, walletVerified: true, role: true, projectId: true },
  });
  if (!u) throw notFound('Member not found.');
  const [balance, earned, inEscrow, higher] = await Promise.all([
    balanceOf(db, u.id),
    earnedBy(db, u.id),
    db.escrow.aggregate({ where: { status: 'LOCKED', bounty: { builderId: u.id } }, _sum: { amount: true } }),
    db.user.count({ where: { integrity: { gt: u.integrity } } }),
  ]);
  return {
    ...u,
    balance: balance.toNumber(),
    earned: earned.toNumber(),
    inEscrow: inEscrow._sum.amount?.toNumber() ?? 0,
    rank: higher + 1,
  };
}