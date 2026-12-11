import type { PoolClient } from 'pg';
import { HttpError, text } from './api';

export const SUBTASK_COLS = 'id, item_id, name, done, assignee, due, position';

/** Checks and normalises the fields of a subtask edit. */
export async function cleanSubtaskPatch(c: PoolClient, b: Record<string, unknown>) {
  const out: { name?: string; done?: boolean; assignee?: number | null; due?: string | null; position?: number } = {};
  if (b.name !== undefined) out.name = text(b.name, 'Subtask', 255);
  if (b.done !== undefined) out.done = !!b.done;
  if (b.assignee !== undefined) {
    if (b.assignee === null) out.assignee = null;
    else {
      const uid = Number(b.assignee);
      const ok = Number.isInteger(uid) && (await c.query('SELECT 1 FROM wm_users WHERE id = $1', [uid])).rowCount;
      if (!ok) throw new HttpError(400, 'Pick a person');
      out.assignee = uid;
    }
  }
  if (b.due !== undefined) {
    if (b.due === null || b.due === '') out.due = null;
    else if (typeof b.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.due) && !Number.isNaN(Date.parse(b.due))) out.due = b.due;
    else throw new HttpError(400, 'Pick a valid date');
  }
  if (typeof b.position === 'number' && Number.isFinite(b.position)) out.position = b.position;
  return out;
}
