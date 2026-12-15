import { cancelBounty, claimBounty, deliverBounty, reviewBounty, setWatch, unclaimBounty } from '@/lib/server/bounties';
import { handle, notFound, readJson } from '@/lib/server/errors';
import { requireViewer } from '@/lib/server/session';

type Ctx = { params: Promise<{ id: string; action: string }> };

/*
  POST   /api/bounties/:id/claim
  POST   /api/bounties/:id/unclaim
  POST   /api/bounties/:id/deliver   { note, proofUrl? }
  POST   /api/bounties/:id/review    { decision: 'approve', note?, rating? } | { decision: 'changes', note }
  POST   /api/bounties/:id/cancel    → refunds escrow
  POST   /api/bounties/:id/watch     / DELETE to unwatch
*/
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { id, action } = await params;
  const viewer = await requireViewer();
  switch (action) {
    case 'claim': return claimBounty(viewer, id);
    case 'unclaim': return unclaimBounty(viewer, id);
    case 'deliver': return deliverBounty(viewer, id, await readJson(req));
    case 'review': return reviewBounty(viewer, id, await readJson(req));
    case 'cancel': return cancelBounty(viewer, id);
    case 'watch': return setWatch(viewer, id, true);
    default: throw notFound('Unknown action.');
  }
});

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const { id, action } = await params;
  if (action !== 'watch') throw notFound('Unknown action.');
  return setWatch(await requireViewer(), id, false);
});