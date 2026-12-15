import { handle, readJson } from '@/lib/server/errors';
import { subscribe } from '@/lib/server/news';
import { getViewer } from '@/lib/server/session';

/** POST /api/newsletter { email } → subscribes to The Weekly Aspiration (works signed in or out) */
export const POST = handle(async (req: Request) => subscribe(await getViewer(), await readJson(req)));