import { getAmbassador } from '@/lib/server/ambassadors';
import { handle } from '@/lib/server/errors';
import { getViewer } from '@/lib/server/session';

/** GET /api/ambassador → your Ambassador profile, activities and stats (plus the review queue for admins) */
export const GET = handle(async () => getAmbassador(await getViewer()));