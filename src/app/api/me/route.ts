import { handle } from '@/lib/server/errors';
import { getMe } from '@/lib/server/me';
import { getViewer } from '@/lib/server/session';

/** GET /api/me → the signed-in member's wallet card, or { member: null } */
export const GET = handle(async () => {
  const v = await getViewer();
  return { member: v ? await getMe(v) : null };
});