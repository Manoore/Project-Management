import { tx } from '@/lib/db';
import { body, id, json, route, text, HttpError } from '@/lib/api';
import { createBoard } from '@/lib/board-logic';

export const POST = route(async (req, user) => {
  const b = await body(req);
  const ws = id(b.workspace_id);
  const name = text(b.name, 'Project name', 80);
  const boardId = await tx(async (c) => {
    const w = await c.query('SELECT 1 FROM wm_workspaces WHERE id = $1', [ws]);
    if (!w.rowCount) throw new HttpError(404, 'Department not found');
    // While projects are limited by department, a new one with no department starts in its creator's, so their colleagues can open it.
    return createBoard(c, ws, name, user.id, b.sample === true, user.limited ? user.department : '');
  });
  return json({ id: boardId }, 201);
});
