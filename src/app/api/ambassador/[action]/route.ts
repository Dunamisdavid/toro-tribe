import { isAmbAction, runAmbassador } from '@/lib/server/ambassadors';
import { handle, notFound, readJson } from '@/lib/server/errors';
import { requireViewer } from '@/lib/server/session';

type Ctx = { params: Promise<{ action: string }> };

/*
  POST /api/ambassador/:action  → returns the updated Ambassador data (same shape as GET)
    apply { region, city, why }
    activity-submit { type: meetup|merchant|recruit, count, city, note } | activity-cancel { activityId }
    admin: application-decide { profileId, decision: accept|reject } | activity-verify { activityId, decision: approve|reject }
*/
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { action } = await params;
  if (!isAmbAction(action)) throw notFound('Unknown action.');
  return runAmbassador(await requireViewer(), action, await readJson(req));
});