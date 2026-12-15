import { handle } from '@/lib/server/errors';
import { getOpportunities } from '@/lib/server/opportunities';
import { getViewer } from '@/lib/server/session';

/** GET /api/opportunities → courses, mentors, hackathons and your incubator status (plus the review queue for admins) */
export const GET = handle(async () => getOpportunities(await getViewer()));