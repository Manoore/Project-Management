import { tx } from '@/lib/db';
import { body, id, json, route, HttpError } from '@/lib/api';
import { cleanSubtaskPatch, SUBTASK_COLS } from '@/lib/subtasks';
import type { Subtask } from '@/lib/types';

export const PATCH = route(async (req, user, p) => {
  const subId = id(p.id);
  const b = await body(req);
  const sub = await tx(async (c) => {
    const cur = (await c.query<Subtask & { board_id: number; item_name: string }>(
      'SELECT s.*, i.board_id, i.name AS item_name FROM wm_subtasks s JOIN wm_items i ON i.id = s.item_id WHERE s.id = $1 FOR UPDATE OF s', [subId])).rows[0];
    if (!cur) throw new HttpError(404, 'Subtask not found');
    const f = await cleanSubtaskPatch(c, b);
    const keys = Object.keys(f) as (keyof typeof f)[];
    if (!keys.length) return cur;
    const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
    const r = await c.query<Subtask>(`UPDATE wm_subtasks SET ${sets} WHERE id = $1 RETURNING ${SUBTASK_COLS}`, [subId, ...keys.map((k) => f[k])]);
    if (f.done !== undefined && f.done !== cur.done) {
      await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)',
        [cur.board_id, cur.item_id, user.id, `${user.name} ${f.done ? 'finished' : 'reopened'} subtask "${cur.name}"`]);
    }
    if (f.assignee && f.assignee !== cur.assignee && f.assignee !== user.id) {
      await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)',
        [f.assignee, cur.item_id, cur.board_id, `${user.name} gave you a subtask on "${cur.item_name}": ${f.name ?? cur.name}`]);
    }
    return r.rows[0];
  });
  return json(sub);
});

/** Removes one subtask. */
export const DELETE = route(async (_req, user, p) => {
  const subId = id(p.id);
  await tx(async (c) => {
    const cur = (await c.query<{ item_id: number; name: string; board_id: number }>(
      'SELECT s.item_id, s.name, i.board_id FROM wm_subtasks s JOIN wm_items i ON i.id = s.item_id WHERE s.id = $1', [subId])).rows[0];
    if (!cur) throw new HttpError(404, 'Subtask not found');
    await c.query('DELETE FROM wm_subtasks WHERE id = $1', [subId]);
    await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)', [cur.board_id, cur.item_id, user.id, `${user.name} removed subtask "${cur.name}"`]);
  });
  return json({ ok: true });
});
