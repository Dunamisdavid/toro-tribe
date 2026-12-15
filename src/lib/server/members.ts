import 'server-only';
import type { Tier } from '@/generated/prisma/client';
import { db } from './db';
import { EARNING_TYPES } from './ledger';
import type { Viewer } from './session';

/*
  The Integrity Board: every member ranked by Integrity, then by Toro$ earned.
  Accounts that only post bounties (organisations / Builders) and have never earned
  or applied as an Ambassador are left out, so the board shows the people doing the work.
*/
const TIER: Record<Tier, 'champion' | 'lead' | 'regional'> = { CHAMPION: 'champion', COUNTRY_LEAD: 'lead', REGIONAL: 'regional' };

export async function listMembers(viewer: Viewer | null) {
  const [users, earnings] = await Promise.all([
    db.user.findMany({
      select: {
        id: true, name: true, handle: true, region: true, projectId: true, integrity: true,
        ambassador: { select: { status: true, tier: true } },
        _count: { select: { postedBounties: true } },
      },
    }),
    db.ledgerEntry.groupBy({ by: ['userId'], where: { type: { in: EARNING_TYPES } }, _sum: { amount: true } }),
  ]);
  const earned = new Map(earnings.map((e) => [e.userId, e._sum.amount?.toNumber() ?? 0]));

  const rows = users
    .map((u) => ({
      id: u.id,
      name: u.name,
      handle: u.handle,
      region: u.region ?? '',
      project: u.projectId ?? 'community',
      integrity: u.integrity,
      earned: earned.get(u.id) ?? 0,
      tier: u.ambassador?.status === 'APPROVED' && u.ambassador.tier ? TIER[u.ambassador.tier] : null,
      you: viewer?.id === u.id,
      builderOnly: u._count.postedBounties > 0 && !earned.get(u.id) && !u.ambassador,
    }))
    .filter((r) => !r.builderOnly || r.you)
    .map((r) => ({ id: r.id, name: r.name, handle: r.handle, region: r.region, project: r.project, integrity: r.integrity, earned: r.earned, tier: r.tier, you: r.you }))
    .sort((a, b) => b.integrity - a.integrity || b.earned - a.earned || a.name.localeCompare(b.name));

  return { items: rows, total: rows.length };
}
export type MemberDto = Awaited<ReturnType<typeof listMembers>>['items'][number];