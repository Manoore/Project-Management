import { tx } from '@/lib/db';
import { body, id, json, route, HttpError } from '@/lib/api';
import { loadBoard } from '@/lib/board-logic';
import { cleanHandoffPlan, sendHandoff } from '@/lib/handoffs';
import { getSettings } from '@/lib/auth';
import { routeAllows } from '@/lib/handoff-access';
import type { Item } from '@/lib/types';

/** Sends a task to another team now, from the "Send to another team" form on the task. */
export const POST = route(async (req, user, p) => {
  const itemId = id(p.id);
  const b = await body(req);
  const plan = cleanHandoffPlan({ to_user: b.to_user, to_team: b.to_team, ask: b.ask, due_days: 0 })!;
  if (!plan.to_team) throw new HttpError(400, 'Pick the department you are sending it to');
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 2000) : '';
  const settings = await getSettings();
  let due: string;
  if (typeof b.due === 'string' && b.due) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.due) || Number.isNaN(Date.parse(b.due))) throw new HttpError(400, 'Pick a valid due date');
    due = b.due;
  } else {
    const d = new Date(); d.setUTCDate(d.getUTCDate() + settings.rules.confirmDays); due = d.toISOString().slice(0, 10);
  }
  const from = user.department || '';
  const result = await tx(async (c) => {
    const item = (await c.query<Item>('SELECT * FROM wm_items WHERE id = $1 FOR UPDATE', [itemId])).rows[0];
    if (!item) throw new HttpError(404, 'Task not found');
    const board = await loadBoard(item.board_id, c);
    const fromTeam = from || board.overview?.department || '';
    if (!routeAllows(settings.handoffAccess, fromTeam, plan.to_team)) {
      throw new HttpError(400, `${fromTeam || 'Your department'} can't hand work to ${plan.to_team}. An admin sets the routes in Admin → Handoffs.`);
    }
    const to = (await c.query<{ name: string }>('SELECT name FROM wm_users WHERE id = $1', [plan.to_user])).rows[0]?.name;
    if (!to) throw new HttpError(400, 'Pick who it goes to');
    const dup = await c.query("SELECT 1 FROM wm_handoffs WHERE item_id = $1 AND to_user = $2 AND status = 'open'", [itemId, plan.to_user]);
    if (dup.rowCount) throw new HttpError(409, 'This task already has an open request to that person');
    // A request sent by hand always gets a task on the receiver's list, so it can't be missed.
    const confirmId = await sendHandoff(c, board, item, plan, { id: user.id, name: user.name }, fromTeam, due, true, note);
    await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)',
      [board.id, itemId, user.id, `${user.name} sent this to ${to} (${plan.to_team}): ${plan.ask}`]);
    await c.query('INSERT INTO wm_updates (item_id, user_id, body) VALUES ($1, $2, $3)',
      [itemId, user.id, `Sent to ${to} (${plan.to_team}), due ${due}: ${plan.ask}${note ? `\n\n${note}` : ''}`]);
    return { confirm_item_id: confirmId, to, due };
  });
  return json(result, 201);
});
