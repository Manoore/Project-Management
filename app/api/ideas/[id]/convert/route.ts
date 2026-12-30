import { tx } from '@/lib/db';
import { body, id, json, route, text, HttpError, requireFeature } from '@/lib/api';
import { createBoard } from '@/lib/board-logic';
import type { Idea } from '@/lib/types';

/** Turns an idea into a project board and links the two. */
export const POST = route(async (req, user, p) => {
  requireFeature(user, 'ideas');
  const iid = id(p.id);
  const b = await body(req);
  const ws = id(b.workspace_id);
  const boardId = await tx(async (c) => {
    const idea = (await c.query<Idea>('SELECT * FROM wm_ideas WHERE id = $1 FOR UPDATE', [iid])).rows[0];
    if (!idea) throw new HttpError(404, 'Idea not found');
    if (idea.board_id) throw new HttpError(409, 'This idea is already a project');
    if (!(await c.query('SELECT 1 FROM wm_workspaces WHERE id = $1', [ws])).rowCount) throw new HttpError(404, 'Department not found');
    const name = text(b.name ?? idea.title, 'Project name', 80);
    const newBoard = await createBoard(c, ws, name, user.id, false, user.limited ? user.department : '');
    const extra = Object.entries(idea.details ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
    await c.query('UPDATE wm_boards SET description = $1 WHERE id = $2',
      [[idea.description, extra].filter(Boolean).join('\n\n').slice(0, 2000), newBoard]);
    await c.query("UPDATE wm_ideas SET stage = 'converted', board_id = $1, workspace_id = $2, updated_at = NOW() WHERE id = $3", [newBoard, ws, iid]);
    return newBoard;
  });
  return json({ board_id: boardId });
});
