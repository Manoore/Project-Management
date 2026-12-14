import { q } from '@/lib/db';
import { body, id, json, route, HttpError } from '@/lib/api';

export const POST = route(async (req) => {
  const b = await body(req);
  if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 500) throw new HttpError(400, 'Select some tasks');
  const ids = b.ids.map(id);
  if (b.action === 'delete') await q('DELETE FROM wm_items WHERE id = ANY($1)', [ids]);
  else if (b.action === 'move') {
    const gid = id(b.group_id);
    // Subtasks move with their parent; one picked without its parent would leave the parent's phase.
    const loose = await q<{ id: number }>('SELECT id FROM wm_items WHERE id = ANY($1) AND parent_id IS NOT NULL AND NOT (parent_id = ANY($1))', [ids]);
    if (loose.length) throw new HttpError(400, 'A subtask stays in its parent task\'s phase. Move the parent task instead.');
    await q('UPDATE wm_items i SET group_id = g.id, updated_at = NOW() FROM wm_groups g WHERE g.id = $1 AND g.board_id = i.board_id AND (i.id = ANY($2) OR i.parent_id = ANY($2))', [gid, ids]);
  } else throw new HttpError(400, 'Unknown action');
  return json({ ok: true });
});
