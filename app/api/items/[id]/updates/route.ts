import { q, tx } from '@/lib/db';
import { body, id, json, route, text, HttpError } from '@/lib/api';
import { loadBoard } from '@/lib/board-logic';
import { notifyWatchers } from '@/lib/watchers';
import type { Item, Update } from '@/lib/types';

export const POST = route(async (req, user, p) => {
  const itemId = id(p.id);
  const b = await body(req);
  const msg = text(b.body, 'Update', 5000);
  const [item] = await q<Item>('SELECT * FROM wm_items WHERE id = $1', [itemId]);
  if (!item) throw new HttpError(404, 'Task not found');
  const board = await loadBoard(item.board_id);
  const update = await tx(async (c) => {
    const u = (await c.query<Update>('INSERT INTO wm_updates (item_id, user_id, body) VALUES ($1,$2,$3) RETURNING id, item_id, user_id, body, created_at', [itemId, user.id, msg])).rows[0];
    // Let everyone assigned to the item know there's a new update.
    const people = new Set<number>();
    for (const col of board.columns) if (col.type === 'person') for (const uid of (item.values[col.id] as number[] | null) ?? []) people.add(uid);
    people.delete(user.id);
    for (const uid of people) {
      await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1,$2,$3,$4)', [uid, itemId, board.id, `${user.name} posted an update on "${item.name}"`]);
    }
    // People watching the project hear about it too, once.
    await notifyWatchers(c, board.id, itemId, `${user.name} posted an update on "${item.name}" in ${board.name}`, [...people, user.id]);
    return u;
  });
  return json(update, 201);
});
