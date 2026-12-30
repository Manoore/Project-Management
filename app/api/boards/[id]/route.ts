import { q, tx } from '@/lib/db';
import { body, id, json, route, text, HttpError } from '@/lib/api';
import { cleanColumns, cleanOverview, loadBoard } from '@/lib/board-logic';
import { getSettings } from '@/lib/auth';
import { fileProjects } from '@/lib/file-projects';
import { scopedLocations } from '@/lib/scope';
import { audit, requireManage, trashProject } from '@/lib/trash';
import { refreshAutoMeasures } from '@/lib/scorecards';
import type { Automation, Group, Item, PlacePlan, RolloutMark } from '@/lib/types';

export const GET = route(async (req, _u, p) => {
  await refreshAutoMeasures(id(p.id));
  const board = await loadBoard(id(p.id));
  // ?part=board returns only the project itself, e.g. to pick up automatic success measures after a task change.
  if (new URL(req.url).searchParams.get('part') === 'board') return json({ board });
  const [groups, items, automations, rollout, plans] = await Promise.all([
    q<Group>('SELECT id, board_id, title, color, position, owner_id FROM wm_groups WHERE board_id = $1 ORDER BY position, id', [board.id]),
    q<Item>(`SELECT i.id, i.board_id, i.group_id, i.name, i.position, i.values, i.handoff, i.depends_on, i.repeat, i.per_clinic, i.clinic_scope, i.clinic_marker, i.parent_id, i.created_at, i.updated_at,
               (SELECT COUNT(*) FROM wm_updates u WHERE u.item_id = i.id) AS update_count
             FROM wm_items i WHERE i.board_id = $1 ORDER BY i.position, i.id`, [board.id]),
    q<Automation>('SELECT id, board_id, trigger, action, enabled, runs FROM wm_automations WHERE board_id = $1 ORDER BY id', [board.id]),
    q<RolloutMark>(`SELECT r.item_id, r.location, r.state, r.updated_by, r.updated_at FROM wm_rollout r
                    JOIN wm_items i ON i.id = r.item_id WHERE i.board_id = $1`, [board.id]),
    q<PlacePlan>(`SELECT p.item_id, p.kind, p.place, p.owner_id, p.due FROM wm_rollout_plan p
                  JOIN wm_items i ON i.id = p.item_id WHERE i.board_id = $1`, [board.id]),
  ]);
  return json({ board, groups, items, automations, rollout, plans });
});

export const PATCH = route(async (req, user, p) => {
  const boardId = id(p.id);
  await loadBoard(boardId);
  const b = await body(req);
  if (b.name !== undefined) await q('UPDATE wm_boards SET name = $1 WHERE id = $2', [text(b.name, 'Project name', 80), boardId]);
  if (b.description !== undefined) await q('UPDATE wm_boards SET description = $1 WHERE id = $2', [text(b.description, 'Description', 2000, true), boardId]);
  if (b.overview !== undefined) {
    // Merge only the fields sent into the stored overview, under a row lock, so concurrent edits keep each other.
    if (!b.overview || typeof b.overview !== 'object') throw new HttpError(400, 'Invalid project details');
    await tx(async (c) => {
      await c.query('SELECT 1 FROM wm_boards WHERE id = $1 FOR UPDATE', [boardId]);
      const cur = await loadBoard(boardId, c);
      const next = cleanOverview({ ...cur.overview, ...(b.overview as object) });
      // Scorecard questions are the same for every clinic and feed the compliance score, so only admins change them.
      if (user.role !== 'admin' && JSON.stringify(next.score_items) !== JSON.stringify(cur.overview.score_items)) throw new HttpError(403, 'Only admins can change the scorecard questions');
      // The owner can delete the project, so only the owner or an admin hands it on. A project with no owner yet can be claimed.
      if ((next.owner_id ?? null) !== (cur.overview.owner_id ?? null) && cur.overview.owner_id) requireManage(user, cur.overview.owner_id, 'change the project owner');
      next.locations = scopedLocations(next, (await getSettings()).locations);
      await c.query('UPDATE wm_boards SET overview = $1 WHERE id = $2', [JSON.stringify(next), boardId]);
      // The sidebar follows the department picked on the Overview.
      if (next.department && next.department !== cur.overview.department) await fileProjects(c);
    });
  }
  if (b.columns !== undefined) {
    const before = await loadBoard(boardId);
    const columns = cleanColumns(b.columns);
    const gone = before.columns.filter((c) => !columns.some((n) => n.id === c.id));
    // Removing a column wipes its values from every task, so it is the owner's or an admin's call.
    if (gone.length) requireManage(user, before.overview?.owner_id, 'delete a column');
    await q('UPDATE wm_boards SET columns = $1 WHERE id = $2', [JSON.stringify(columns), boardId]);
    const removed = before.columns.filter((c) => !columns.some((n) => n.id === c.id)).map((c) => c.id);
    if (removed.length) {
      await q('UPDATE wm_items SET values = values - $1::text[] WHERE board_id = $2', [removed, boardId]);
      await audit(null, user, 'deleted', `column${gone.length === 1 ? '' : 's'} ${gone.map((c) => `"${c.title}"`).join(', ')} in project "${before.name}"`);
    }
  }
  if (b.overview !== undefined || b.columns !== undefined) await refreshAutoMeasures(boardId);
  return json(await loadBoard(boardId));
});

/** The project goes to the trash, where an admin can restore it for 30 days. */
export const DELETE = route(async (_req, user, p) => {
  const board = await loadBoard(id(p.id));
  requireManage(user, board.overview?.owner_id, 'delete this project');
  await tx((c) => trashProject(c, board.id, user));
  return json({ ok: true });
});
