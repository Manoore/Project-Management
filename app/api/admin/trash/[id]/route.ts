import { id, json, requireAdmin, route } from '@/lib/api';
import { restoreTrash } from '@/lib/trash';

/** Restores a deleted department, project, phase or tasks. */
export const POST = route(async (_req, user, p) => {
  requireAdmin(user);
  return json(await restoreTrash(id(p.id), user));
});
