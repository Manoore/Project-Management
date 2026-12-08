import { q, tx } from '@/lib/db';
import { body, id, json, route, HttpError } from '@/lib/api';
import { loadBoard } from '@/lib/board-logic';

/** Marks one rollout action item at one location: done by the site, confirmed by their manager, or cleared. */
export const POST = route(async (req, user, p) => {
  const itemId = id(p.id);
  const b = await body(req);
  const location = String(b.location ?? '').trim();
  const state = b.state === 'done' || b.state === 'confirmed' ? b.state : null;
  if (b.state !== null && !state) throw new HttpError(400, 'Invalid state');
  return tx(async (c) => {
    const item = (await c.query<{ board_id: number; name: string }>('SELECT board_id, name FROM wm_items WHERE id = $1', [itemId])).rows[0];
    if (!item) throw new HttpError(404, 'Item not found');
    const board = await loadBoard(item.board_id, c);
    if (!board.overview.locations.includes(location)) throw new HttpError(400, 'That location is not part of this project');
    if (state) {
      await c.query(`INSERT INTO wm_rollout (item_id, location, state, updated_by) VALUES ($1, $2, $3, $4)
                     ON CONFLICT (item_id, location) DO UPDATE SET state = EXCLUDED.state, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
        [itemId, location, state, user.id]);
    } else {
      await c.query('DELETE FROM wm_rollout WHERE item_id = $1 AND location = $2', [itemId, location]);
    }
    const label = state === 'done' ? 'marked done' : state === 'confirmed' ? 'confirmed' : 'cleared';
    await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)',
      [board.id, itemId, user.id, `${user.name} ${label} ${location}`]);
    return json({ item_id: itemId, location, state });
  });
});
