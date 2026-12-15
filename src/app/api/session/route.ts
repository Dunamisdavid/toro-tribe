import { cookies } from 'next/headers';
import { z } from 'zod';
import { db } from '@/lib/server/db';
import { forbidden, handle, notFound, readJson } from '@/lib/server/errors';
import { getMe } from '@/lib/server/me';
import { demoAuthOn, SESSION_COOKIE } from '@/lib/server/session';

/*
  POST   /api/session  { walletAddress }  → demo sign-in (only when DEMO_AUTH=true)
  DELETE /api/session                     → sign out
  Phase 3 replaces POST with a ToroNet wallet signature check.
*/
const body = z.object({ walletAddress: z.string().trim().regex(/^0x[0-9a-fA-F]{40}$/, 'must be a 0x… wallet address') });

export const POST = handle(async (req: Request) => {
  if (!demoAuthOn()) throw forbidden('Wallet sign-in is coming soon.', 'auth_disabled');
  const { walletAddress } = body.parse(await readJson(req));
  const user = await db.user.findUnique({ where: { walletAddress }, select: { id: true, name: true, handle: true, integrity: true, role: true } });
  if (!user) throw notFound('No Toro Tribe member uses this wallet yet.');
  (await cookies()).set(SESSION_COOKIE, walletAddress, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 30,
  });
  return getMe(user);
});

export const DELETE = handle(async () => {
  (await cookies()).delete(SESSION_COOKIE);
  return { ok: true };
});