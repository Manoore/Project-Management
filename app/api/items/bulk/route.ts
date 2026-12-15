import { q, tx } from '@/lib/db';
import { body, id, json, route, HttpError } from '@/lib/api';
import { BULK_DELETE_LIMIT, canManageProject } from '@/lib/permissions';
import { trashItems } from '@/lib/trash';
import { refreshAutoMeasures } from '@/lib/scorecards';

export const POST = route(async (req, user) => {
  const b = await body(req);
  if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 500) throw new HttpError(400, 'Select some tasks');
  const ids = b.ids.map(id);
  if (b.action === 'delete') {
    if (ids.length > BULK_DELETE_LIMIT) {
      // Deleting many tasks at once is the owner's or an admin's call, in every project they span.
      const owners = await q<{ owner_id: number | null }>(
        "SELECT DISTINCT (b.overview->>'owner_id')::int AS owner_id FROM wm_items i JOIN wm_boards b ON b.id = i.board_id WHERE i.id = ANY($1)", [ids]);
      if (owners.some((o) => !canManageProject(user, o.owner_id))) throw new HttpError(403, `Only the project owner or an admin can delete more than ${BULK_DELETE_LIMIT} tasks at once.`);
    }
    const boards = await q<{ board_id: number }>('SELECT DISTINCT board_id FROM wm_items WHERE id = ANY($1)', [ids]);
    await tx((c) => trashItems(c, ids, user));
    for (const r of boards) await refreshAutoMeasures(r.board_id);
  }
  else if (b.action === 'move') {
    const gid = id(b.group_id);
    // Subtasks move with their parent; one picked without its parent would leave the parent's phase.
    const loose = await q<{ id: number }>('SELECT id FROM wm_items WHERE id = ANY($1) AND parent_id IS NOT NULL AND NOT (parent_id = ANY($1))', [ids]);
    if (loose.length) throw new HttpError(400, 'A subtask stays in its parent task\'s phase. Move the parent task instead.');
    await q('UPDATE wm_items i SET group_id = g.id, updated_at = NOW() FROM wm_groups g WHERE g.id = $1 AND g.board_id = i.board_id AND (i.id = ANY($2) OR i.parent_id = ANY($2))', [gid, ids]);
  } else throw new HttpError(400, 'Unknown action');
  return json({ ok: true });
});
