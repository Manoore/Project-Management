import { q, tx } from '@/lib/db';
import { loadBoard } from '@/lib/board-logic';
import { requireManage, trashPhase } from '@/lib/trash';
import { body, id, json, route, text, HttpError } from '@/lib/api';
import { refreshAutoMeasures } from '@/lib/scorecards';
import type { Group } from '@/lib/types';

export const PATCH = route(async (req, _u, p) => {
  const gid = id(p.id);
  const b = await body(req);
  if (!(await q('SELECT 1 FROM wm_groups WHERE id = $1', [gid])).length) throw new HttpError(404, 'Group not found');
  if (b.title !== undefined) await q('UPDATE wm_groups SET title = $1 WHERE id = $2', [text(b.title, 'Group name', 80), gid]);
  if (typeof b.color === 'string' && /^#[0-9a-f]{6}$/i.test(b.color)) await q('UPDATE wm_groups SET color = $1 WHERE id = $2', [b.color, gid]);
  if (typeof b.position === 'number' && Number.isFinite(b.position)) await q('UPDATE wm_groups SET position = $1 WHERE id = $2', [b.position, gid]);
  const [g] = await q<Group>('SELECT id, board_id, title, color, position FROM wm_groups WHERE id = $1', [gid]);
  return json(g);
});

export const DELETE = route(async (_req, user, p) => {
  const gid = id(p.id);
  const [g] = await q<{ board_id: number }>('SELECT board_id FROM wm_groups WHERE id = $1', [gid]);
  if (!g) throw new HttpError(404, 'Group not found');
  const [{ n }] = await q<{ n: number }>('SELECT COUNT(*) AS n FROM wm_groups WHERE board_id = $1', [g.board_id]);
  if (n <= 1) throw new HttpError(400, 'A project needs at least one phase');
  requireManage(user, (await loadBoard(g.board_id)).overview?.owner_id, 'delete a phase');
  await tx((c) => trashPhase(c, gid, user));
  await refreshAutoMeasures(g.board_id);
  return json({ ok: true });
});
