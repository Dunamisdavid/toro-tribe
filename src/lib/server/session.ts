import 'server-only';
import { db } from './db';
import { unauthorized } from './errors';
import { readSession } from './auth';
import { applyAdminWallets } from './roles';

/*
  Who is making the request: the member in the signed session cookie (see auth.ts).
  Members sign in with their ToroNet Wallet (browser signature, or address + password).

  DEMO_AUTH=true additionally allows "sign in as any wallet address" through POST /api/session.
  It is for local testing only — never set it on the live site.
*/
export const demoAuthOn = () => process.env.DEMO_AUTH === 'true';

export type Viewer = { id: string; name: string; handle: string; integrity: number; role: 'MEMBER' | 'ADMIN' };

export async function getViewer(): Promise<Viewer | null> {
  const uid = await readSession(); // reading the cookie also marks the route as per-request
  if (!uid) return null;
  const u = await db.user.findUnique({
    where: { id: uid },
    select: { id: true, name: true, handle: true, integrity: true, role: true, walletAddress: true },
  });
  if (!u) return null;
  const a = await applyAdminWallets(u); // wallets in ADMIN_WALLETS become admin
  return { id: a.id, name: a.name, handle: a.handle, integrity: a.integrity, role: a.role };
}

export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) throw unauthorized();
  return v;
}