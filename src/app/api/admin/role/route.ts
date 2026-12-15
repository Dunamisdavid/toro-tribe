import { RoleInput, setRole } from '@/lib/server/admin';
import { handle, readJson } from '@/lib/server/errors';
import { requireViewer } from '@/lib/server/session';

/** POST /api/admin/role { userId, role: 'MEMBER' | 'ADMIN' } → change a member's role. Admins only. */
export const POST = handle(async (req: Request) => {
  const viewer = await requireViewer();
  return setRole(viewer, RoleInput.parse(await readJson(req)));
});