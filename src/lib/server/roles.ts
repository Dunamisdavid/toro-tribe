import 'server-only';
import { db } from './db';

/*
  ADMIN_WALLETS (Amplify setting): wallet addresses, separated by commas, that are always admin.
  Use it for the first admins (no Prisma Studio needed). These members can't be demoted on the
  Admin page — remove the address from ADMIN_WALLETS first.
*/
export function adminWallets(): Set<string> {
  return new Set((process.env.ADMIN_WALLETS ?? '').split(/[,\s]+/).map((a) => a.trim().toLowerCase()).filter(Boolean));
}

export const isListedAdmin = (walletAddress: string) => adminWallets().has(walletAddress.toLowerCase());

/** Makes a member admin if their wallet is in ADMIN_WALLETS and they aren't yet (logged in RoleChange). */
export async function applyAdminWallets<U extends { id: string; walletAddress: string; role: 'MEMBER' | 'ADMIN' }>(u: U): Promise<U> {
  if (u.role === 'ADMIN' || !isListedAdmin(u.walletAddress)) return u;
  await db.$transaction([
    db.user.update({ where: { id: u.id }, data: { role: 'ADMIN' } }),
    db.roleChange.create({ data: { userId: u.id, from: u.role, to: 'ADMIN', note: 'ADMIN_WALLETS' } }),
  ]);
  return { ...u, role: 'ADMIN' };
}