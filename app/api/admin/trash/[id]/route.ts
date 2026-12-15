import { id, json, requireAdmin, route } from '@/lib/api';
import { refreshAutoMeasures } from '@/lib/scorecards';
import { restoreTrash } from '@/lib/trash';

/** Restores a deleted department, project, phase or tasks. */
export const POST = route(async (_req, user, p) => {
  requireAdmin(user);
  const r = await restoreTrash(id(p.id), user);
  // Restored tasks count again in measures filled in from tasks.
  if (r.board_id) await refreshAutoMeasures(r.board_id);
  return json(r);
});
