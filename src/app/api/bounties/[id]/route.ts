import { getBounty, updateBounty } from '@/lib/server/bounties';
import { handle, readJson } from '@/lib/server/errors';
import { getViewer, requireViewer } from '@/lib/server/session';

type Ctx = { params: Promise<{ id: string }> };

/*
  GET   /api/bounties/:id
  PATCH /api/bounties/:id  { any of the post fields }  → builder only, open bounties only; reward changes re-balance escrow
*/
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  return getBounty(await getViewer(), id);
});

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const { id } = await params;
  return updateBounty(await requireViewer(), id, await readJson(req));
});