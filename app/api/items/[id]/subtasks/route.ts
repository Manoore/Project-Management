import { q, tx } from '@/lib/db';
import { body, id, json, route, HttpError } from '@/lib/api';
import { cleanSubtaskPatch, SUBTASK_COLS } from '@/lib/subtasks';
import type { Subtask } from '@/lib/types';

/** A task's subtasks, in order. */
export const GET = route(async (_req, _user, p) => {
  return json(await q<Subtask>(`SELECT ${SUBTASK_COLS} FROM wm_subtasks WHERE item_id = $1 ORDER BY position, id`, [id(p.id)]));
});

/** Adds a subtask to the end of a task's list. */
export const POST = route(async (req, user, p) => {
  const itemId = id(p.id);
  const b = await body(req);
  const sub = await tx(async (c) => {
    const item = (await c.query<{ board_id: number }>('SELECT board_id FROM wm_items WHERE id = $1 FOR UPDATE', [itemId])).rows[0];
    if (!item) throw new HttpError(404, 'Task not found');
    const f = await cleanSubtaskPatch(c, { name: b.name, assignee: b.assignee ?? null, due: b.due ?? null });
    if (!f.name) throw new HttpError(400, 'Subtask is required');
    const r = await c.query<Subtask>(
      `INSERT INTO wm_subtasks (item_id, name, assignee, due, position)
       VALUES ($1, $2, $3, $4, (SELECT COALESCE(MAX(position), 0) + 1 FROM wm_subtasks WHERE item_id = $1)) RETURNING ${SUBTASK_COLS}`,
      [itemId, f.name, f.assignee ?? null, f.due ?? null]);
    await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)', [item.board_id, itemId, user.id, `${user.name} added subtask "${f.name}"`]);
    if (f.assignee && f.assignee !== user.id) {
      await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)', [f.assignee, itemId, item.board_id, `${user.name} gave you a subtask: ${f.name}`]);
    }
    return r.rows[0];
  });
  return json(sub, 201);
});
