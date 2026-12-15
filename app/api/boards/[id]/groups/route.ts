import { q } from '@/lib/db';
import { body, id, json, route, text } from '@/lib/api';
import { loadBoard } from '@/lib/board-logic';
import { PALETTE, type Group } from '@/lib/types';

export const POST = route(async (req, _u, p) => {
  const board = await loadBoard(id(p.id));
  const b = await body(req);
  const title = text(b.title ?? 'New group', 'Group name', 80);
  const top = b.top === true;
  const [g] = await q<Group>(
    `INSERT INTO wm_groups (board_id, title, color, position)
     VALUES ($1, $2, $3, (SELECT ${top ? 'COALESCE(MIN(position),1) - 1' : 'COALESCE(MAX(position),0) + 1'} FROM wm_groups WHERE board_id = $1))
     RETURNING id, board_id, title, color, position, owner_id`,
    [board.id, title, PALETTE[Math.floor(Math.random() * 11)]]);
  return json(g, 201);
});
