import { q, tx } from '@/lib/db';
import { loadBoard } from '@/lib/board-logic';
import { requireManage, trashPhase } from '@/lib/trash';
import { body, id, json, route, text, HttpError } from '@/lib/api';
import { refreshAutoMeasures } from '@/lib/scorecards';
import type { Group } from '@/lib/types';

export const PATCH = route(async (req, user, p) => {
  const gid = id(p.id);
  const b = await body(req);
  if (!(await q('SELECT 1 FROM wm_groups WHERE id = $1', [gid])).length) throw new HttpError(404, 'Group not found');
  if (b.title !== undefined) await q('UPDATE wm_groups SET title = $1 WHERE id = $2', [text(b.title, 'Group name', 80), gid]);
  if (typeof b.color === 'string' && /^#[0-9a-f]{6}$/i.test(b.color)) await q('UPDATE wm_groups SET color = $1 WHERE id = $2', [b.color, gid]);
  if (b.owner_id !== undefined) {
    // A phase owner answers for that part of the project, such as a director's piece of a VP's project.
    const oid = b.owner_id === null || b.owner_id === '' ? null : id(b.owner_id);
    if (oid !== null && !(await q('SELECT 1 FROM wm_users WHERE id = $1', [oid])).length) throw new HttpError(404, 'Person not found');
    const [before] = await q<{ owner_id: number | null; board_id: number; title: string }>('SELECT owner_id, board_id, title FROM wm_groups WHERE id = $1', [gid]);
    await q('UPDATE wm_groups SET owner_id = $1 WHERE id = $2', [oid, gid]);
    if (oid && oid !== user.id && oid !== before.owner_id) {
      await q('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, NULL, $2, $3)',
        [oid, before.board_id, `${user.name} made you the owner of the phase "${before.title}"`]);
    }
  }
  if (typeof b.position === 'number' && Number.isFinite(b.position)) await q('UPDATE wm_groups SET position = $1 WHERE id = $2', [b.position, gid]);
  const [g] = await q<Group>('SELECT id, board_id, title, color, position, owner_id FROM wm_groups WHERE id = $1', [gid]);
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
