import { handle } from '@/lib/server/errors';
import { newsState } from '@/lib/server/news';
import { getViewer } from '@/lib/server/session';

/** GET /api/news/state → { member, read: [postId…], subscribed } */
export const GET = handle(async () => newsState(await getViewer()));