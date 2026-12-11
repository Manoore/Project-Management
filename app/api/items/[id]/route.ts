import { q, tx } from '@/lib/db';
import { body, id, json, route, text, HttpError } from '@/lib/api';
import { cleanValue, describeValue, loadBoard, notifyNewAssignees, runAutomations, userNames } from '@/lib/board-logic';
import { afterStatusChange, cleanHandoffPlan } from '@/lib/handoffs';
import { getSettings } from '@/lib/auth';
import { routeAllows } from '@/lib/handoff-access';
import type { Activity, Item, Subtask, Update } from '@/lib/types';

const ITEM_COLS = 'id, board_id, group_id, name, position, values, handoff, created_at, updated_at, (SELECT COUNT(*) FROM wm_updates u WHERE u.item_id = wm_items.id) AS update_count';

export const GET = route(async (_req, _u, p) => {
  const itemId = id(p.id);
  const [item] = await q<Item>(`SELECT ${ITEM_COLS} FROM wm_items WHERE id = $1`, [itemId]);
  if (!item) throw new HttpError(404, 'Item not found');
  const [updates, activity, subtasks] = await Promise.all([
    q<Update>('SELECT id, item_id, user_id, body, created_at FROM wm_updates WHERE item_id = $1 ORDER BY created_at DESC, id DESC', [itemId]),
    q<Activity>('SELECT id, item_id, user_id, text, created_at FROM wm_activity WHERE item_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100', [itemId]),
    q<Subtask>('SELECT id, item_id, name, done, assignee, due, position FROM wm_subtasks WHERE item_id = $1 ORDER BY position, id', [itemId]),
  ]);
  return json({ item, updates, activity, subtasks });
});

export const PATCH = route(async (req, user, p) => {
  const itemId = id(p.id);
  const b = await body(req);
  const item = await tx(async (c) => {
    const cur = (await c.query<Item>('SELECT * FROM wm_items WHERE id = $1 FOR UPDATE', [itemId])).rows[0];
    if (!cur) throw new HttpError(404, 'Item not found');
    const board = await loadBoard(cur.board_id, c);
    const log = (t: string) => c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1,$2,$3,$4)', [board.id, itemId, user.id, t]);
    if (b.name !== undefined) {
      const name = text(b.name, 'Item name', 255);
      if (name !== cur.name) { await c.query('UPDATE wm_items SET name = $1, updated_at = NOW() WHERE id = $2', [name, itemId]); await log(`${user.name} renamed this item to "${name}"`); }
      cur.name = name;
    }
    if (b.group_id !== undefined && Number(b.group_id) !== cur.group_id) {
      const g = (await c.query<{ title: string }>('SELECT title FROM wm_groups WHERE id = $1 AND board_id = $2', [id(b.group_id), board.id])).rows[0];
      if (!g) throw new HttpError(404, 'Group not found');
      await c.query('UPDATE wm_items SET group_id = $1, updated_at = NOW() WHERE id = $2', [Number(b.group_id), itemId]);
      await log(`${user.name} moved this item to ${g.title}`);
      cur.group_id = Number(b.group_id);
    }
    if (b.handoff !== undefined) {
      const plan = cleanHandoffPlan(b.handoff);
      if (plan) {
        // Admin → Handoffs can limit which teams hand work to which.
        const { handoffAccess } = await getSettings();
        const from = user.department || board.overview?.department || '';
        if (!routeAllows(handoffAccess, from, plan.to_team)) {
          throw new HttpError(400, plan.to_team ? `${from || 'Your team'} can't hand work to ${plan.to_team}. An admin sets the routes in Admin → Handoffs.` : 'Pick the team that confirms it');
        }
      }
      await c.query('UPDATE wm_items SET handoff = $1 WHERE id = $2', [plan ? JSON.stringify(plan) : null, itemId]);
      await log(plan ? `${user.name} set this task to need confirmation: ${plan.ask}` : `${user.name} removed the confirmation step`);
    }
    if (typeof b.position === 'number' && Number.isFinite(b.position)) {
      await c.query('UPDATE wm_items SET position = $1 WHERE id = $2', [b.position, itemId]);
    }
    if (b.values && typeof b.values === 'object') {
      const names = await userNames(c);
      for (const [colId, raw] of Object.entries(b.values as Record<string, unknown>)) {
        const col = board.columns.find((x) => x.id === colId);
        if (!col) throw new HttpError(400, 'Unknown column');
        const after = cleanValue(col, raw);
        const latest = (await c.query<Item>('SELECT * FROM wm_items WHERE id = $1', [itemId])).rows[0];
        const before = latest.values[colId] ?? null;
        if (JSON.stringify(before) === JSON.stringify(after)) continue;
        const values = { ...latest.values, [colId]: after };
        await c.query('UPDATE wm_items SET values = $1, updated_at = NOW() WHERE id = $2', [JSON.stringify(values), itemId]);
        await log(`${user.name} changed ${col.title} from ${describeValue(col, before, names)} to ${describeValue(col, after, names)}`);
        const updated = { ...latest, values };
        await notifyNewAssignees(c, board, updated, col, before, after, user.id, user.name);
        await runAutomations(c, board, updated, { type: 'changed', columnId: colId, before, after }, user.id);
        await afterStatusChange(c, board, updated, colId, before, user.id, user.name);
      }
    }
    return (await c.query<Item>(`SELECT ${ITEM_COLS} FROM wm_items WHERE id = $1`, [itemId])).rows[0];
  });
  return json(item);
});

export const DELETE = route(async (_req, _u, p) => {
  await q('DELETE FROM wm_items WHERE id = $1', [id(p.id)]);
  return json({ ok: true });
});
