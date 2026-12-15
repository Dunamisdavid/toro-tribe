import { handle } from '@/lib/server/errors';
import { listMembers } from '@/lib/server/members';
import { getViewer } from '@/lib/server/session';

/** GET /api/members → the Integrity Board, ranked (your own row has you: true) */
export const GET = handle(async () => listMembers(await getViewer()));