import { z } from 'zod';
import { issueNonce } from '@/lib/server/auth';
import { handle, readJson } from '@/lib/server/errors';

/** POST /api/auth/nonce { address } → { message } for the browser wallet to sign (valid 10 minutes, once) */
const body = z.object({ address: z.string().trim() });

export const POST = handle(async (req: Request) => {
  const { address } = body.parse(await readJson(req));
  return issueNonce(address, new URL(req.url).host);
});