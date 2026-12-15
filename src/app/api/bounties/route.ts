import type { NextRequest } from 'next/server';
import { listBounties, postBounty } from '@/lib/server/bounties';
import { handle, readJson } from '@/lib/server/errors';
import { getViewer, requireViewer } from '@/lib/server/session';

/*
  GET  /api/bounties?q=&project=&cat=&status=open,claimed&sort=new|reward|minint&elig=true&mine=posted|claimed|watching&limit=&cursor=
  POST /api/bounties  { title, description, terms[], category, reward, minIntegrity, projectId }  → locks reward in escrow
*/
export const GET = handle(async (req: NextRequest) => {
  const viewer = await getViewer();
  return listBounties(viewer, Object.fromEntries(req.nextUrl.searchParams));
});

export const POST = handle(async (req: NextRequest) => {
  const viewer = await requireViewer();
  return postBounty(viewer, await readJson(req));
});
