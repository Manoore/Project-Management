import { sendInstantEmails } from './notify-email';
// Handoffs between teams, and the company-wide rules that keep them moving.
import type { PoolClient } from 'pg';
import { notifyWatchers } from './watchers';
import { one, q, tx } from './db';
import { HttpError } from './api';
import { getSettings } from './auth';
import { loadBoard, notifyUnblocked, syncDoneAt } from './board-logic';
import { isBlockedLabel, itemState, todayISO } from './health';
import { routeAllows } from './handoff-access';
import type { Board, CellValue, Handoff, HandoffPlan, Item } from './types';

export function cleanHandoffPlan(input: unknown): HandoffPlan | null {
  if (input === null) return null;
  if (!input || typeof input !== 'object') throw new HttpError(400, 'Invalid handoff');
  const h = input as Partial<HandoffPlan>;
  const ask = String(h.ask ?? '').trim().slice(0, 300);
  const to_user = Number.isInteger(h.to_user) && (h.to_user as number) > 0 ? (h.to_user as number) : null;
  if (!ask) throw new HttpError(400, 'Say what the other department should confirm');
  if (!to_user) throw new HttpError(400, 'Pick who confirms it');
  const due = Number(h.due_days);
  return { to_user, to_team: String(h.to_team ?? '').trim().slice(0, 60), ask, due_days: Number.isInteger(due) && due >= 0 && due <= 60 ? due : 3 };
}

const addDays = (n: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

async function notify(c: PoolClient, userId: number | null, board: Board, itemId: number, text: string) {
  if (!userId) return;
  await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)', [userId, itemId, board.id, text]);
}

function statusLabelId(board: Board, pick: 'done' | 'stuck') {
  const col = board.columns.find((x) => x.type === 'status');
  const label = col?.labels?.find((l) => (pick === 'done' ? l.done : isBlockedLabel(l)));
  return col && label ? { col: col.id, label: label.id } : null;
}

async function setStatus(c: PoolClient, board: Board, itemId: number, pick: 'done' | 'stuck', actorId: number) {
  const s = statusLabelId(board, pick);
  if (!s) return;
  const wasDone = !!(await c.query<{ done_at: string | null }>('SELECT done_at FROM wm_items WHERE id = $1', [itemId])).rows[0]?.done_at;
  await c.query(`UPDATE wm_items SET values = jsonb_set(values, ARRAY[$1::text], to_jsonb($2::text)), updated_at = NOW() WHERE id = $3`, [s.col, s.label, itemId]);
  await syncDoneAt(c, board, [itemId]);
  // Tasks waiting on this one hear that they can start.
  if (pick === 'done' && !wasDone) await notifyUnblocked(c, board, itemId, actorId);
}

/**
 * Runs after a task's status changes. A finished task with a handoff plan creates a
 * confirmation task for the receiving person; a finished confirmation task closes its handoff.
 */
export async function afterStatusChange(c: PoolClient, board: Board, item: Item, colId: string, before: CellValue, actorId: number, actorName: string) {
  const col = board.columns.find((x) => x.id === colId);
  if (col?.type !== 'status' || board.columns.find((x) => x.type === 'status')?.id !== colId) return;
  const wasDone = !!col.labels?.find((l) => l.id === before)?.done;
  if (wasDone || !itemState(board.columns, item).done) return;

  // A confirmation task was finished on the board: that confirms the handoff.
  const open = (await c.query<Handoff>("SELECT * FROM wm_handoffs WHERE confirm_item_id = $1 AND status = 'open'", [item.id])).rows[0];
  if (open) {
    await c.query("UPDATE wm_handoffs SET status = 'confirmed', resolved_at = NOW(), resolved_by = $1 WHERE id = $2", [actorId, open.id]);
    await notify(c, open.from_user, board, open.item_id, `${actorName} confirmed: ${open.ask}`);
  }

  const plan = (await c.query<{ handoff: HandoffPlan | null }>('SELECT handoff FROM wm_items WHERE id = $1', [item.id])).rows[0]?.handoff;
  if (!plan) return;
  // Only this plan's own handoff stops it going out again; a request sent by hand to someone else doesn't.
  const live = await c.query("SELECT 1 FROM wm_handoffs WHERE item_id = $1 AND to_user = $2 AND ask = $3 AND status IN ('open', 'confirmed')", [item.id, plan.to_user, plan.ask]);
  if (live.rowCount) return;
  const settings = await getSettings();
  // The sending team is the finisher's own team, falling back to the project's department.
  const fromTeam = (await c.query<{ department: string }>('SELECT department FROM wm_users WHERE id = $1', [actorId])).rows[0]?.department || board.overview?.department || '';
  // Routes are checked again here: the plan may predate them, or someone on another team may finish the task.
  if (!routeAllows(settings.handoffAccess, fromTeam, plan.to_team)) {
    await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)',
      [board.id, item.id, actorId, `No handoff sent: ${fromTeam || 'this team'} can't hand work to ${plan.to_team || 'that team'} under the routes in Admin → Handoffs`]);
    return;
  }
  await sendHandoff(c, board, item, plan, { id: actorId, name: actorName }, fromTeam, addDays(settings.rules.confirmDays), settings.rules.handoffTasks);
}

/**
 * Hands a task to another person now: makes them a confirmation task (when the rule is on),
 * records the handoff and notifies them. The note, if any, goes on both tasks as an update.
 */
export async function sendHandoff(c: PoolClient, board: Board, item: Pick<Item, 'id' | 'name'>, plan: HandoffPlan,
  actor: { id: number; name: string }, fromTeam: string, due: string, makeTask: boolean, note = '') {
  const actorId = actor.id, actorName = actor.name;
  let confirmId: number | null = null;
  if (makeTask) {
    const person = board.columns.find((x) => x.type === 'person');
    const date = board.columns.find((x) => x.type === 'date');
    const status = board.columns.find((x) => x.type === 'status');
    const values: Record<string, CellValue> = {};
    if (person && plan.to_user) values[person.id] = [plan.to_user];
    if (date) values[date.id] = due;
    if (status) values[status.id] = status.labels?.[0]?.id ?? null;
    const group = (await c.query<{ id: number }>('SELECT id FROM wm_groups WHERE board_id = $1 ORDER BY position, id LIMIT 1', [board.id])).rows[0];
    if (group) {
      const r = await c.query<{ id: number }>(
        'INSERT INTO wm_items (board_id, group_id, name, values, position, created_by) VALUES ($1, $2, $3, $4, (SELECT COALESCE(MIN(position), 1) - 1 FROM wm_items WHERE group_id = $2), $5) RETURNING id',
        [board.id, group.id, `Confirm: ${plan.ask}`.slice(0, 255), JSON.stringify(values), actorId]);
      confirmId = r.rows[0].id;
      await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)',
        [board.id, confirmId, actorId, note ? `${actorName} sent this from "${item.name}"` : `Created automatically when "${item.name}" was done`]);
      if (note) await c.query('INSERT INTO wm_updates (item_id, user_id, body) VALUES ($1, $2, $3)', [confirmId, actorId, note]);
    }
  }
  await c.query(`INSERT INTO wm_handoffs (board_id, item_id, confirm_item_id, from_user, to_user, from_team, to_team, ask, due)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [board.id, item.id, confirmId, actorId, plan.to_user, fromTeam, plan.to_team, plan.ask, due]);
  await notify(c, plan.to_user, board, confirmId ?? item.id, `${actorName} handed off "${item.name}". Please confirm: ${plan.ask}`);
  return confirmId;
}

/** The receiving person answers a handoff. */
export async function answerHandoff(handoffId: number, answer: 'confirm' | 'not_right', note: string, userId: number, userName: string) {
  return tx(async (c) => {
    const h = (await c.query<Handoff>('SELECT * FROM wm_handoffs WHERE id = $1 FOR UPDATE', [handoffId])).rows[0];
    if (!h) throw new HttpError(404, 'Handoff not found');
    if (h.status !== 'open') throw new HttpError(409, 'This handoff was already answered');
    const board = await loadBoard(h.board_id, c);
    await c.query('UPDATE wm_handoffs SET status = $1, response = $2, resolved_at = NOW(), resolved_by = $3 WHERE id = $4',
      [answer === 'confirm' ? 'confirmed' : 'not_right', note.slice(0, 1000), userId, h.id]);
    if (h.confirm_item_id) await setStatus(c, board, h.confirm_item_id, 'done', userId);
    if (answer === 'confirm') {
      await notify(c, h.from_user, board, h.item_id, `${userName} confirmed: ${h.ask}`);
      await notifyWatchers(c, board.id, h.item_id, `${userName} confirmed "${h.ask}" in ${board.name}`, [userId, h.from_user]);
    } else {
      // Send the original task back so the sending team can fix it and finish it again.
      await setStatus(c, board, h.item_id, 'stuck', userId);
      await c.query('INSERT INTO wm_updates (item_id, user_id, body) VALUES ($1, $2, $3)',
        [h.item_id, userId, `Not right yet${note ? `: ${note}` : ''}. Finish this task again once it is fixed and it goes back for confirmation.`]);
      await notify(c, h.from_user, board, h.item_id, `${userName} says "${h.ask}" is not right yet${note ? `: ${note}` : ''}`);
      await notifyWatchers(c, board.id, h.item_id, `${userName} sent "${h.ask}" back as not right yet in ${board.name}`, [userId, h.from_user]);
    }
    return h.id;
  });
}

export const HANDOFF_SELECT = `SELECT h.id, h.board_id, h.item_id, h.confirm_item_id, h.from_user, h.to_user, h.from_team, h.to_team, h.ask,
  h.status, to_char(h.due, 'YYYY-MM-DD') AS due, h.response, h.created_at, h.resolved_at, i.name AS item_name, b.name AS board_name
  FROM wm_handoffs h JOIN wm_items i ON i.id = h.item_id JOIN wm_boards b ON b.id = h.board_id`;

export function handoffStuck(h: Pick<Handoff, 'status' | 'created_at'>, days: number) {
  return h.status === 'open' && Date.now() - Date.parse(h.created_at) > days * 86400000;
}

let lastRun = 0;
/**
 * Time-based rules. Runs at most every 10 minutes, from ordinary page loads and from the daily cron,
 * and records what it has done so nobody is told twice.
 */
export async function runTimedRules(force = false) {
  if (!force && Date.now() - lastRun < 10 * 60000) return;
  lastRun = Date.now();
  const { rules } = await getSettings();
  if (rules.stuckAlerts) {
    const stuck = await q<Handoff & { owner_id: number | null }>(
      `SELECT h.*, (b.overview->>'owner_id')::int AS owner_id FROM wm_handoffs h JOIN wm_boards b ON b.id = h.board_id
       WHERE h.status = 'open' AND NOT h.stuck_notified AND h.created_at < NOW() - make_interval(days => $1)`, [rules.stuckDays]);
    for (const h of stuck) {
      await tx(async (c) => {
        const board = await loadBoard(h.board_id, c);
        const text = `Handoff stuck ${rules.stuckDays}+ days: ${h.ask}`;
        for (const u of new Set([h.from_user, h.to_user, h.owner_id])) await notify(c, u, board, h.confirm_item_id ?? h.item_id, text);
        await c.query('UPDATE wm_handoffs SET stuck_notified = TRUE WHERE id = $1', [h.id]);
      });
    }
  }
  if (rules.overdueAlerts) {
    const today = todayISO();
    const cutoff = (() => { const d = new Date(); d.setUTCDate(d.getUTCDate() - rules.overdueDays); return d.toISOString().slice(0, 10); })();
    // Two queries for the whole company, not one per project: every project, then every task not yet flagged.
    const [boards, candidates] = await Promise.all([
      q<Board>('SELECT id, workspace_id, name, description, columns, position, overview FROM wm_boards'),
      q<Item>(`SELECT i.id, i.board_id, i.name, i.values FROM wm_items i
               WHERE NOT EXISTS (SELECT 1 FROM wm_rule_log r WHERE r.rule = 'overdue' AND r.item_id = i.id)`),
    ]);
    for (const board of boards) {
      const date = board.columns.find((x) => x.type === 'date');
      const person = board.columns.find((x) => x.type === 'person');
      if (!date) continue;
      const late = candidates.filter((i) => i.board_id === board.id && typeof i.values[date.id] === 'string' && (i.values[date.id] as string) < cutoff);
      for (const item of late) {
        if (itemState(board.columns, item).done) continue;
        await tx(async (c) => {
          const ins = await c.query("INSERT INTO wm_rule_log (rule, item_id) VALUES ('overdue', $1) ON CONFLICT DO NOTHING", [item.id]);
          if (!ins.rowCount) return;
          const people = new Set<number | null>([...((person && (item.values[person.id] as number[] | null)) || []), board.overview?.owner_id ?? null]);
          for (const u of people) await notify(c, u, board, item.id, `"${item.name}" is ${rules.overdueDays}+ days overdue (due ${item.values[date.id]}, today ${today})`);
        });
      }
    }
  }
  await sendInstantEmails();
}

export async function openHandoffCount() {
  return (await one<{ n: number }>("SELECT COUNT(*)::int AS n FROM wm_handoffs WHERE status = 'open'"))?.n ?? 0;
}
