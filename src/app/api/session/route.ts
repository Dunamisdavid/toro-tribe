import { z } from 'zod';
import { db } from '@/lib/server/db';
import { endSession, startSession } from '@/lib/server/auth';
import { forbidden, handle, notFound, readJson } from '@/lib/server/errors';
import { getMe } from '@/lib/server/me';
import { demoAuthOn } from '@/lib/server/session';

/*
  POST   /api/session  { walletAddress }  → demo sign-in, ONLY when DEMO_AUTH=true (local testing)
  DELETE /api/session                     → sign out
  Real sign-in: /api/auth/nonce + /api/auth/signature, or /api/auth/password.
*/
const body = z.object({ walletAddress: z.string().trim().regex(/^0x[0-9a-fA-F]{40}$/, 'must be a 0x… wallet address') });

export const POST = handle(async (req: Request) => {
  if (!demoAuthOn()) throw forbidden('Demo sign-in is switched off. Sign in with your ToroNet Wallet.', 'auth_disabled');
  const { walletAddress } = body.parse(await readJson(req));
  const user = await db.user.findUnique({ where: { walletAddress: walletAddress.toLowerCase() }, select: { id: true, name: true, handle: true, integrity: true, role: true } });
  if (!user) throw notFound('No Toro Tribe member uses this wallet yet.');
  await startSession(user.id);
  return getMe(user);
});

export const DELETE = handle(async () => {
  await endSession();
  return { ok: true };
});