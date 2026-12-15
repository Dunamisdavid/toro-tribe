import { z } from 'zod';
import { findOrCreateMember, startSession, verifySignature } from '@/lib/server/auth';
import { handle, readJson } from '@/lib/server/errors';
import { getMe } from '@/lib/server/me';

/** POST /api/auth/signature { address, signature } → signs in with a browser wallet; returns the wallet card */
const body = z.object({
  address: z.string().trim(),
  signature: z.string().trim().regex(/^0x[0-9a-fA-F]+$/, 'invalid signature'),
});

export const POST = handle(async (req: Request) => {
  const { address, signature } = body.parse(await readJson(req));
  const wallet = await verifySignature(address, signature, new URL(req.url).host);
  const user = await findOrCreateMember(wallet, 'BROWSER');
  await startSession(user.id);
  return getMe(user);
});