import { openBoards } from '@/lib/access';
import { q } from '@/lib/db';
import { body, json, route } from '@/lib/api';
import type { Notification } from '@/lib/types';

export const GET = route(async (_req, user) => {
  const open = await openBoards(user);
  const rows = await q<Notification>(
    `SELECT n.id, n.item_id, n.board_id, n.text, n.read, n.created_at, i.name AS item_name, b.name AS board_name
     FROM wm_notifications n LEFT JOIN wm_items i ON i.id = n.item_id LEFT JOIN wm_boards b ON b.id = n.board_id
     WHERE n.user_id = $1 AND ($2::int[] IS NULL OR n.board_id IS NULL OR n.board_id = ANY($2)) ORDER BY n.created_at DESC, n.id DESC LIMIT 50`, [user.id, open && [...open]]);
  return json(rows);
});

export const POST = route(async (req, user) => {
  const b = await body(req);
  if (typeof b.id === 'number') await q('UPDATE wm_notifications SET read = TRUE WHERE id = $1 AND user_id = $2', [b.id, user.id]);
  else await q('UPDATE wm_notifications SET read = TRUE WHERE user_id = $1', [user.id]);
  return json({ ok: true });
});
