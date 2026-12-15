import 'server-only';
import { cookies } from 'next/headers';
import { db } from './db';
import { unauthorized } from './errors';

/*
  Who is making the request.

  PHASE 2 (now): "demo sign-in". Connect Wallet sends a wallet address and we keep it in an
  httpOnly cookie. Anyone could type any address, so this is ONLY switched on when
  DEMO_AUTH=true (local + staging). In production leave DEMO_AUTH unset.

  PHASE 3: Connect Wallet signs a message with the ToroNet wallet, the server verifies the
  signature and issues the same cookie. Nothing else in the API changes.
*/
export const SESSION_COOKIE = 'tt_wallet';
export const demoAuthOn = () => process.env.DEMO_AUTH === 'true';

export type Viewer = { id: string; name: string; handle: string; integrity: number; role: 'MEMBER' | 'ADMIN' };

export async function getViewer(): Promise<Viewer | null> {
  // read the cookie first: this also tells Next.js the route is per-request, never pre-rendered
  const wallet = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!demoAuthOn()) return null;
  if (!wallet) return null;
  return db.user.findUnique({
    where: { walletAddress: wallet },
    select: { id: true, name: true, handle: true, integrity: true, role: true },
  });
}

export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) throw unauthorized();
  return v;
}