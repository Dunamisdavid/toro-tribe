import 'server-only';
import { db } from './db';
import { unauthorized } from './errors';
import { readSession } from './auth';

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
  return db.user.findUnique({
    where: { id: uid },
    select: { id: true, name: true, handle: true, integrity: true, role: true },
  });
}

export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) throw unauthorized();
  return v;
}