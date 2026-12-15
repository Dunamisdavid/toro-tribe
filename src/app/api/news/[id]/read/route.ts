import { handle } from '@/lib/server/errors';
import { markRead } from '@/lib/server/news';
import { requireViewer } from '@/lib/server/session';

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/news/:id/read → marks the update as read for the signed-in member */
export const POST = handle(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  return markRead(await requireViewer(), id);
});