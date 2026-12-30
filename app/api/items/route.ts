import { requireBoards } from '@/lib/access';
import { tx } from '@/lib/db';
import { body, id, json, route, text, HttpError } from '@/lib/api';
import { cleanValue, loadBoard, runAutomations, syncDoneAt } from '@/lib/board-logic';
import { refreshAutoMeasures } from '@/lib/scorecards';
import type { CellValue, Item } from '@/lib/types';

export const POST = route(async (req, user) => {
  const b = await body(req);
  await requireBoards(user, [id(b.board_id)]);
  const board = await loadBoard(id(b.board_id));
  let groupId = id(b.group_id);
  const name = text(b.name, 'Task name', 255);
  const values: Record<string, CellValue> = {};
  if (b.values && typeof b.values === 'object') {
    for (const [k, v] of Object.entries(b.values as Record<string, unknown>)) {
      const col = board.columns.find((c) => c.id === k);
      if (col) values[k] = cleanValue(col, v);
    }
  }
  const item = await tx(async (c) => {
    // A subtask sits under a top-level task of the same project, in that task's phase.
    let parentId: number | null = null;
    if (b.parent_id != null) {
      const parent = (await c.query<{ id: number; group_id: number; parent_id: number | null }>('SELECT id, group_id, parent_id FROM wm_items WHERE id = $1 AND board_id = $2', [id(b.parent_id), board.id])).rows[0];
      if (!parent) throw new HttpError(404, 'Parent task not found in this project');
      if (parent.parent_id) throw new HttpError(400, 'Subtasks can\'t have their own subtasks');
      parentId = parent.id; groupId = parent.group_id;
    }
    const g = await c.query('SELECT 1 FROM wm_groups WHERE id = $1 AND board_id = $2', [groupId, board.id]);
    if (!g.rowCount) throw new HttpError(404, 'Group not found');
    const pos = await c.query(`SELECT ${b.top ? 'COALESCE(MIN(position),1) - 1' : 'COALESCE(MAX(position),0) + 1'} AS p FROM wm_items WHERE group_id = $1`, [groupId]);
    const r = await c.query<Item>(
      'INSERT INTO wm_items (board_id, group_id, name, values, position, created_by, parent_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [board.id, groupId, name, JSON.stringify(values), pos.rows[0].p, user.id, parentId]);
    const created = r.rows[0];
    await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1,$2,$3,$4)', [board.id, created.id, user.id, parentId ? `${user.name} created this subtask` : `${user.name} created this task`]);
    await runAutomations(c, board, created, { type: 'created' }, user.id);
    await syncDoneAt(c, board, [created.id]);
    return (await c.query<Item>('SELECT id, board_id, group_id, name, position, values, depends_on, parent_id, created_at, updated_at, 0 AS update_count FROM wm_items WHERE id = $1', [created.id])).rows[0];
  });
  await refreshAutoMeasures(board.id);
  return json(item, 201);
});
