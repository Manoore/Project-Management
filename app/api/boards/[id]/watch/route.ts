import { q, tx } from '@/lib/db';
import { id, json, route } from '@/lib/api';
import { loadBoard } from '@/lib/board-logic';
import { addWatcher } from '@/lib/watchers';

/** Watch a project: it shows on your My projects and you are told about its updates, without owning it. Viewers can watch too. */
export const POST = route(async (_req, user, p) => {
  const board = await loadBoard(id(p.id));
  await tx((c) => addWatcher(c, board.id, user.id));
  return json({ watching: true });
});

export const DELETE = route(async (_req, user, p) => {
  await q('DELETE FROM wm_watchers WHERE board_id = $1 AND user_id = $2', [id(p.id), user.id]);
  return json({ watching: false });
});
