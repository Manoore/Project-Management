// Repeating tasks: when one is done, the next one is made with the next due date.
import type { PoolClient } from 'pg';
import { HttpError } from './api';
import { dueColumn, hoursColumns, todayISO } from './health';
import { REPEATS, type Board, type CellValue, type Item, type PlacePlan, type Repeat } from './types';

export function cleanRepeat(v: unknown): Repeat | null {
  if (v === null || v === '' || v === undefined) return null;
  const r = REPEATS.find((x) => x.id === v);
  if (!r) throw new HttpError(400, 'Repeat must be every day, week, month or quarter');
  return r.id;
}

/** Reads "Weekly", "every month", "Daily" and the like from a sheet. */
export function parseRepeat(v: string): Repeat | null | undefined {
  const s = v.trim().toLowerCase();
  if (!s || /^(no|none|never|once|-|—)$/.test(s)) return null;
  if (/day|daily/.test(s)) return 'daily';
  if (/week/.test(s)) return 'weekly';
  if (/quarter/.test(s)) return 'quarterly';
  if (/month/.test(s)) return 'monthly';
  return undefined;
}

function step(date: string, r: Repeat): string {
  const [y, m, d] = date.split('-').map(Number);
  if (r === 'daily' || r === 'weekly') {
    const t = new Date(Date.UTC(y, m - 1, d + (r === 'daily' ? 1 : 7)));
    return t.toISOString().slice(0, 10);
  }
  // Months keep the day, or the month's last day when it is shorter (Jan 31 → Feb 28).
  const add = r === 'monthly' ? 1 : 3;
  const last = new Date(Date.UTC(y, m - 1 + add + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + add, Math.min(d, last))).toISOString().slice(0, 10);
}

/** The next due date: one step on from this one, and never in the past. */
export function nextDue(due: string | null, r: Repeat, today = todayISO()): string {
  let next = step(due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : today, r);
  for (let i = 0; next <= today && i < 400; i++) next = step(next, r);
  // Long overdue: start again from today rather than stepping on for years.
  return next <= today ? step(today, r) : next;
}

/**
 * Runs when a task has just become done. A repeating task gets its next copy, once:
 * same phase, owner and estimate, status back to the start, the next due date, no actual hours.
 * Subtasks come along the same way.
 */
export async function repeatTask(c: PoolClient, board: Board, itemId: number, actorId: number) {
  const item = (await c.query<Item & { repeated_to: number | null }>('SELECT * FROM wm_items WHERE id = $1', [itemId])).rows[0];
  if (!item?.repeat || item.repeated_to) return null;
  const status = board.columns.find((x) => x.type === 'status');
  const date = dueColumn(board.columns);
  const actual = hoursColumns(board.columns).actual;
  const fresh = (values: Record<string, CellValue>, due: string | null) => {
    const v: Record<string, CellValue> = { ...values };
    if (status) v[status.id] = status.labels?.find((l) => !l.done)?.id ?? null;
    for (const col of board.columns) if (col.role === 'actual') delete v[col.id];
    if (actual) delete v[actual.id];
    if (date) v[date.id] = due;
    return v;
  };
  const due = date ? (item.values[date.id] as string | null) ?? null : null;
  const next = nextDue(due, item.repeat);
  const shift = due ? Date.parse(next) - Date.parse(due) : 0;
  const r = await c.query<{ id: number }>(
    `INSERT INTO wm_items (board_id, group_id, name, values, position, created_by, parent_id, handoff, repeat, per_clinic, clinic_scope, clinic_marker)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [board.id, item.group_id, item.name, JSON.stringify(fresh(item.values, next)), item.position + 0.001, actorId, item.parent_id ?? null,
      item.handoff ? JSON.stringify(item.handoff) : null, item.repeat, !!item.per_clinic, item.clinic_scope ? JSON.stringify(item.clinic_scope) : null, item.clinic_marker ?? null]);
  const newId = r.rows[0].id;
  await c.query('UPDATE wm_items SET repeated_to = $1 WHERE id = $2', [newId, item.id]);
  // Each region's and clinic's owner stays, and its due date moves by the same amount as the task's.
  const copyPlans = async (fromId: number, toId: number) => {
    const plans = (await c.query<PlacePlan>('SELECT kind, place, owner_id, due FROM wm_rollout_plan WHERE item_id = $1', [fromId])).rows;
    for (const p of plans) {
      const moved = p.due ? (shift ? new Date(Date.parse(p.due) + shift).toISOString().slice(0, 10) : nextDue(p.due, item.repeat!)) : null;
      await c.query('INSERT INTO wm_rollout_plan (item_id, kind, place, owner_id, due, updated_by) VALUES ($1, $2, $3, $4, $5, $6)', [toId, p.kind, p.place, p.owner_id, moved, actorId]);
    }
  };
  await copyPlans(item.id, newId);
  // Subtasks of a repeating task repeat with it, their dates moved by the same amount.
  const kids = (await c.query<Item>('SELECT * FROM wm_items WHERE parent_id = $1 ORDER BY position, id', [item.id])).rows;
  for (const k of kids) {
    const kd = date ? (k.values[date.id] as string | null) ?? null : null;
    const moved = kd ? (shift ? new Date(Date.parse(kd) + shift).toISOString().slice(0, 10) : next) : null;
    const kid = await c.query<{ id: number }>(`INSERT INTO wm_items (board_id, group_id, name, values, position, created_by, parent_id, handoff, per_clinic, clinic_scope, clinic_marker)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [board.id, k.group_id, k.name, JSON.stringify(fresh(k.values, moved)), k.position, actorId, newId, k.handoff ? JSON.stringify(k.handoff) : null, !!k.per_clinic,
        k.clinic_scope ? JSON.stringify(k.clinic_scope) : null, k.clinic_marker ?? null]);
    await copyPlans(k.id, kid.rows[0].id);
  }
  const label = REPEATS.find((x) => x.id === item.repeat)!.label.toLowerCase();
  await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)',
    [board.id, newId, actorId, `Made automatically when the last "${item.name}" was done. Repeats ${label}.`]);
  return newId;
}
