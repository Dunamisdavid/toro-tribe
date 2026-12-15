import { handle, notFound, readJson } from '@/lib/server/errors';
import { isOppAction, runOpportunity } from '@/lib/server/opportunities';
import { requireViewer } from '@/lib/server/session';

type Ctx = { params: Promise<{ action: string }> };

/*
  POST /api/opportunities/:action  → returns the updated opportunities (same shape as GET)
    course-enroll | course-lesson | course-drop        { courseId }
    mentor-book | mentor-cancel                        { mentorId }
    hack-register { hackathonId, name, size } | hack-unregister { hackathonId }
    incubator-apply { projectName, pitch, track } | incubator-withdraw | milestone-submit { position }
    admin: incubator-decide { applicationId, decision: accept|reject } | milestone-verify { applicationId, position }
*/
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { action } = await params;
  if (!isOppAction(action)) throw notFound('Unknown action.');
  return runOpportunity(await requireViewer(), action, await readJson(req));
});