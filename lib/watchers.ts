import type { PoolClient } from 'pg';
import { itemState } from './health';
import type { Board, CellValue, Item } from './types';

/** Starts watching a project. Watching twice is a no-op. */
export async function addWatcher(c: PoolClient, boardId: number, userId: number) {
  await c.query('INSERT INTO wm_watchers (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [boardId, userId]);
}

/** Tells everyone watching a project about something on one of its tasks, except the person who did it and anyone already told. */
export async function notifyWatchers(c: PoolClient, boardId: number, itemId: number | null, text: string, skip: Iterable<number | null> = []) {
  const left = new Set(skip);
  const { rows } = await c.query<{ user_id: number }>('SELECT user_id FROM wm_watchers WHERE board_id = $1', [boardId]);
  for (const { user_id } of rows) {
    if (left.has(user_id)) continue;
    await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)', [user_id, itemId, boardId, text]);
  }
}

/** After a task's status changed: watchers hear when it is done or stuck, not about every step in between. */
export async function notifyWatchersOfStatus(c: PoolClient, board: Board, item: Item, colId: string, before: CellValue, actorId: number, actorName: string) {
  const col = board.columns.find((x) => x.type === 'status');
  if (!col || col.id !== colId) return;
  const prev = itemState(board.columns, { ...item, values: { ...item.values, [colId]: before } });
  const now = itemState(board.columns, item);
  const text = now.done && !prev.done ? `${actorName} finished "${item.name}" in ${board.name}`
    : now.blocked && !prev.blocked ? `${actorName} marked "${item.name}" stuck in ${board.name}`
    : null;
  if (text) await notifyWatchers(c, board.id, item.id, text, [actorId]);
}
