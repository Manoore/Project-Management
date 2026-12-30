import { boardsOfItems, requireBoards } from '@/lib/access';
import { q, tx } from '@/lib/db';
import { body, id, json, route, HttpError } from '@/lib/api';
import { BULK_DELETE_LIMIT, canManageProject } from '@/lib/permissions';
import { trashItems } from '@/lib/trash';
import { refreshAutoMeasures } from '@/lib/scorecards';
import { cleanValue, describeValue, loadBoard, notifyUnblocked, runAutomations, syncDoneAt, userNames } from '@/lib/board-logic';
import type { Item, User } from '@/lib/types';

export const POST = route(async (req, user) => {
  const b = await body(req);
  if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 500) throw new HttpError(400, 'Select some tasks');
  const ids = b.ids.map(id);
  if (user.limited) await requireBoards(user, await boardsOfItems(ids));
  if (b.action === 'delete') {
    if (ids.length > BULK_DELETE_LIMIT) {
      // Deleting many tasks at once is the owner's or an admin's call, in every project they span.
      const owners = await q<{ owner_id: number | null }>(
        "SELECT DISTINCT (b.overview->>'owner_id')::int AS owner_id FROM wm_items i JOIN wm_boards b ON b.id = i.board_id WHERE i.id = ANY($1)", [ids]);
      if (owners.some((o) => !canManageProject(user, o.owner_id))) throw new HttpError(403, `Only the project owner or an admin can delete more than ${BULK_DELETE_LIMIT} tasks at once.`);
    }
    const boards = await q<{ board_id: number }>('SELECT DISTINCT board_id FROM wm_items WHERE id = ANY($1)', [ids]);
    await tx((c) => trashItems(c, ids, user));
    for (const r of boards) await refreshAutoMeasures(r.board_id);
  }
  else if (b.action === 'move') {
    const gid = id(b.group_id);
    // Subtasks move with their parent; one picked without its parent would leave the parent's phase.
    const loose = await q<{ id: number }>('SELECT id FROM wm_items WHERE id = ANY($1) AND parent_id IS NOT NULL AND NOT (parent_id = ANY($1))', [ids]);
    if (loose.length) throw new HttpError(400, 'A subtask stays in its parent task\'s phase. Move the parent task instead.');
    await q('UPDATE wm_items i SET group_id = g.id, updated_at = NOW() FROM wm_groups g WHERE g.id = $1 AND g.board_id = i.board_id AND (i.id = ANY($2) OR i.parent_id = ANY($2))', [gid, ids]);
  } else if (b.action === 'assign') {
    return json(await assign([...new Set(ids)], b, user));
  } else throw new HttpError(400, 'Unknown action');
  return json({ ok: true });
});

/** Puts one or more people on many tasks of one project, adding to who is there or replacing them. */
async function assign(ids: number[], b: Record<string, unknown>, user: User) {
  if (!Array.isArray(b.people) || !b.people.length || b.people.length > 20) throw new HttpError(400, 'Pick between 1 and 20 people');
  const people = [...new Set(b.people.map(id))];
  const result = await tx(async (c) => {
    // Locked in one order, so two bulk changes can't wait on each other.
    const items = (await c.query<Item & { done_at: string | null }>('SELECT * FROM wm_items WHERE id = ANY($1) ORDER BY id FOR UPDATE', [ids])).rows;
    if (!items.length) throw new HttpError(404, 'Those tasks no longer exist');
    if (items.some((i) => i.board_id !== items[0].board_id)) throw new HttpError(400, 'Pick tasks from one project');
    const board = await loadBoard(items[0].board_id, c);
    const col = board.columns.find((x) => x.id === b.column_id && x.type === 'person');
    if (!col) throw new HttpError(400, 'Pick a Person column');
    const names = await userNames(c);
    if (people.some((p) => !names.has(p))) throw new HttpError(404, 'Person not found');
    const added = new Map<number, Item[]>();
    let changed = 0;
    for (const { id: itemId } of items) {
      // Read again: an automation on an earlier task may have touched this one.
      const item = (await c.query<Item & { done_at: string | null }>('SELECT * FROM wm_items WHERE id = $1', [itemId])).rows[0];
      const before = (item.values[col.id] as number[] | null) ?? [];
      const want = b.replace === true ? people : [...new Set([...before, ...people])];
      if (want.length > 20) throw new HttpError(400, `"${item.name}" would have more than 20 people on it`);
      if (want.length === before.length && want.every((u) => before.includes(u))) continue;
      const after = cleanValue(col, want);
      const values = { ...item.values, [col.id]: after };
      await c.query('UPDATE wm_items SET values = $1, updated_at = NOW() WHERE id = $2', [JSON.stringify(values), itemId]);
      await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)',
        [board.id, itemId, user.id, `${user.name} changed ${col.title} from ${describeValue(col, before, names)} to ${describeValue(col, after, names)}`]);
      for (const u of want) if (u !== user.id && !before.includes(u)) added.set(u, [...(added.get(u) ?? []), item]);
      await runAutomations(c, board, { ...item, values }, { type: 'changed', columnId: col.id, before, after }, user.id);
      await syncDoneAt(c, board, [itemId]);
      if (!item.done_at) await notifyUnblocked(c, board, itemId, user.id);
      changed++;
    }
    // One notification each, however many tasks they were given.
    for (const [u, list] of added) {
      await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)', list.length === 1
        ? [u, list[0].id, board.id, `${user.name} assigned you to "${list[0].name}"`]
        : [u, null, board.id, `${user.name} assigned you to ${list.length} tasks in ${board.name}`]);
    }
    return { changed, boardId: board.id };
  });
  await refreshAutoMeasures(result.boardId);
  return { changed: result.changed };
}
