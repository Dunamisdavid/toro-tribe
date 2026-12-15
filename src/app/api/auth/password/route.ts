import { z } from 'zod';
import { findOrCreateMember, startSession } from '@/lib/server/auth';
import { handle, readJson, unauthorized } from '@/lib/server/errors';
import { getMe } from '@/lib/server/me';
import { ToronetError, verifyWalletPassword } from '@/lib/server/toronet';
import { ApiError } from '@/lib/server/errors';

/*
  POST /api/auth/password { address, password } → signs in with a ToroNet custodial wallet.
  The password goes straight to the ToroNet API to be checked. It is never stored or logged.
*/
const body = z.object({
  address: z.string().trim().regex(/^0x[0-9a-fA-F]{40}$/, 'enter your 0x… ToroNet wallet address'),
  password: z.string().min(1, 'enter your wallet password').max(200),
});

// simple per-address brake against password guessing (per server instance)
const tries = new Map<string, { n: number; until: number }>();
function brake(addr: string) {
  const t = tries.get(addr);
  if (t && t.until > Date.now() && t.n >= 5) throw new ApiError(429, 'Too many attempts — wait a few minutes and try again.', 'rate_limited');
}
function failed(addr: string) {
  const t = tries.get(addr);
  const fresh = !t || t.until < Date.now();
  tries.set(addr, { n: fresh ? 1 : t!.n + 1, until: fresh ? Date.now() + 10 * 60_000 : t!.until });
}

export const POST = handle(async (req: Request) => {
  const { address, password } = body.parse(await readJson(req));
  const addr = address.toLowerCase();
  brake(addr);
  let ok = false;
  try { ok = await verifyWalletPassword(address, password); }
  catch (e) {
    if (e instanceof ToronetError) throw new ApiError(502, 'Can’t reach the ToroNet network right now. Please try again shortly.', 'toronet_down');
    throw e;
  }
  if (!ok) { failed(addr); throw unauthorized('Wallet address or password is wrong.'); }
  tries.delete(addr);
  const user = await findOrCreateMember(addr, 'TORONET');
  await startSession(user.id);
  return getMe(user);
});