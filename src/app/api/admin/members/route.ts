import { adminOverview } from '@/lib/server/admin';
import { handle } from '@/lib/server/errors';
import { requireViewer } from '@/lib/server/session';

/** GET /api/admin/members?q= → members (search), admin count and the role-change log. Admins only. */
export const GET = handle(async (req: Request) => {
  const q = new URL(req.url).searchParams.get('q') ?? '';
  return adminOverview(await requireViewer(), q);
});