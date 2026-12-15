import 'server-only';
import { z } from 'zod';
import { db } from './db';
import { forbidden, notFound } from './errors';
import { isListedAdmin } from './roles';
import type { Viewer } from './session';

/*
  Admin page: find members and make / remove admins. Every change is written to RoleChange.
  Safety rules:
  - only admins can see or change roles
  - you can't remove your own admin role
  - the last admin can never be removed
  - wallets in ADMIN_WALLETS can't be removed here (take them out of the setting first)
*/
const needAdmin = (v: Viewer) => { if (v.role !== 'ADMIN') throw forbidden('Only Toro Tribe admins can do this.'); };

export async function adminOverview(viewer: Viewer, q: string) {
  needAdmin(viewer);
  const term = q.trim().slice(0, 60);
  const where = term
    ? { OR: [
        { name: { contains: term, mode: 'insensitive' as const } },
        { handle: { contains: term, mode: 'insensitive' as const } },
        { walletAddress: { contains: term.toLowerCase() } },
      ] }
    : {};
  const [members, total, admins, log] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: [{ role: 'desc' }, { lastSignInAt: { sort: 'desc', nulls: 'last' } }, { name: 'asc' }],
      take: 50,
      select: { id: true, name: true, handle: true, walletAddress: true, role: true, integrity: true, lastSignInAt: true },
    }),
    db.user.count({ where }),
    db.user.count({ where: { role: 'ADMIN' } }),
    db.roleChange.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, from: true, to: true, note: true, createdAt: true, user: { select: { name: true, handle: true } }, by: { select: { name: true, handle: true } } },
    }),
  ]);
  return {
    members: members.map((m) => ({
      id: m.id, name: m.name, handle: m.handle, wallet: m.walletAddress, role: m.role, integrity: m.integrity,
      lastSignInAt: m.lastSignInAt?.toISOString() ?? null,
      you: m.id === viewer.id,
      locked: isListedAdmin(m.walletAddress), // set by ADMIN_WALLETS
    })),
    total,
    admins,
    log: log.map((l) => ({
      id: l.id, from: l.from, to: l.to, at: l.createdAt.toISOString(),
      member: `${l.user.name} (${l.user.handle})`,
      by: l.by ? `${l.by.name} (${l.by.handle})` : l.note === 'ADMIN_WALLETS' ? 'ADMIN_WALLETS setting' : 'removed member',
    })),
  };
}
export type AdminOverview = Awaited<ReturnType<typeof adminOverview>>;

export const RoleInput = z.object({ userId: z.string().min(1).max(40), role: z.enum(['MEMBER', 'ADMIN']) });

export async function setRole(viewer: Viewer, input: z.infer<typeof RoleInput>) {
  needAdmin(viewer);
  return db.$transaction(async (tx) => {
    // one role change at a time, so two admins can't remove each other at once and leave none
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7461001)`;
    const me = await tx.user.findUnique({ where: { id: viewer.id }, select: { role: true } });
    if (me?.role !== 'ADMIN') throw forbidden('You are no longer an admin.');

    const target = await tx.user.findUnique({ where: { id: input.userId }, select: { id: true, name: true, role: true, walletAddress: true } });
    if (!target) throw notFound('Member not found.');
    if (target.role === input.role) return { id: target.id, role: target.role, changed: false };

    if (input.role === 'MEMBER') {
      if (target.id === viewer.id) throw forbidden('You can’t remove your own admin role. Ask another admin.');
      if (isListedAdmin(target.walletAddress)) throw forbidden(`${target.name} is set as admin in ADMIN_WALLETS. Remove the wallet there first.`);
      const admins = await tx.user.count({ where: { role: 'ADMIN' } });
      if (admins <= 1) throw forbidden('This is the last admin. Make someone else admin first.');
    }

    await tx.user.update({ where: { id: target.id }, data: { role: input.role } });
    await tx.roleChange.create({ data: { userId: target.id, byId: viewer.id, from: target.role, to: input.role } });
    return { id: target.id, role: input.role, changed: true };
  });
}