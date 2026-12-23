// "I'm stuck": tells one person who can help, with what is needed.
import type { PoolClient } from 'pg';
import type { Board, Item } from './types';

/**
 * Tells the project owner that a task is stuck. When the project has no owner, or the owner is the
 * one who is stuck, it goes to the phase owner, and failing that to the manager of whoever flagged it.
 * Returns who was told, or null when there is nobody to tell.
 */
export async function alertStuck(c: PoolClient, board: Board, item: Pick<Item, 'id' | 'name' | 'group_id'>, actor: { id: number; name: string }, note = '') {
  const phase = (await c.query<{ owner_id: number | null }>('SELECT owner_id FROM wm_groups WHERE id = $1', [item.group_id])).rows[0];
  const me = (await c.query<{ manager_id: number | null }>('SELECT manager_id FROM wm_users WHERE id = $1', [actor.id])).rows[0];
  const order = [board.overview?.owner_id, phase?.owner_id, me?.manager_id].filter((u): u is number => !!u && u !== actor.id);
  // The project's owner is kept as a plain number, so it can point at someone who has since been removed.
  const people = (await c.query<{ id: number; name: string }>('SELECT id, name FROM wm_users WHERE id = ANY($1::int[])', [order])).rows;
  const to = order.map((u) => people.find((p) => p.id === u)).find(Boolean);
  if (!to) return null;
  await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)',
    [to.id, item.id, board.id, note ? `${actor.name} is stuck on "${item.name}": ${note}` : `${actor.name} marked "${item.name}" as stuck`]);
  return to;
}
