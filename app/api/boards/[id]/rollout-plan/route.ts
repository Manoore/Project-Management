import { tx } from '@/lib/db';
import { body, id, json, route, HttpError } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { loadBoard, userNames } from '@/lib/board-logic';
import { mergePlans, type PlanPatch } from '@/lib/rollout-plan';
import type { PlacePlan, PlanPlace } from '@/lib/types';

const MAX_TASKS = 1000;

/** Sets who does clinic tasks at some regions or clinics, and by when. A field left out stays; null clears it. */
export const POST = route(async (req, user, p) => {
  const boardId = id(p.id);
  const b = await body(req);
  if (!Array.isArray(b.item_ids) || !b.item_ids.length || b.item_ids.length > MAX_TASKS) throw new HttpError(400, `Pick between 1 and ${MAX_TASKS} tasks`);
  const ids = [...new Set(b.item_ids.map(id))];
  if (!Array.isArray(b.places) || !b.places.length || b.places.length > 200) throw new HttpError(400, 'Pick a region or clinic');
  const places: PlanPlace[] = (b.places as Partial<PlanPlace>[]).map((x) => ({ kind: x?.kind === 'clinic' ? 'clinic' : 'region', place: String(x?.place ?? '').trim() }));
  const patch: PlanPatch = {};
  if (b.owner_id !== undefined) patch.owner_id = b.owner_id === null ? null : id(b.owner_id);
  if (b.due !== undefined) {
    const due = b.due === null ? null : String(b.due);
    if (due && (!/^2\d{3}-\d{2}-\d{2}$/.test(due) || new Date(`${due}T00:00:00Z`).toJSON()?.slice(0, 10) !== due)) throw new HttpError(400, 'Invalid due date');
    patch.due = due || null;
  }
  if (!Object.keys(patch).length) throw new HttpError(400, 'Set an owner or a due date');
  const { locations } = await getSettings();
  return tx(async (c) => {
    const board = await loadBoard(boardId, c);
    const regions = new Set(locations.filter((l) => board.overview.locations.includes(l.name)).map((l) => l.region || 'Other'));
    if (places.some((x) => (x.kind === 'clinic' ? !board.overview.locations.includes(x.place) : !regions.has(x.place)))) throw new HttpError(400, 'That region or clinic is not part of this project');
    const names = await userNames(c);
    if (patch.owner_id && !names.has(patch.owner_id)) throw new HttpError(404, 'Person not found');
    // Locked in one order, so two bulk changes can't wait on each other.
    const items = (await c.query<{ id: number; name: string }>('SELECT id, name FROM wm_items WHERE id = ANY($1) AND board_id = $2 ORDER BY id FOR UPDATE', [ids, boardId])).rows;
    if (items.length !== ids.length) throw new HttpError(404, 'Some of those tasks are no longer in this project');
    const before = (await c.query<PlacePlan>('SELECT item_id, kind, place, owner_id, due FROM wm_rollout_plan WHERE item_id = ANY($1)', [ids])).rows;
    const same = (a: PlacePlan, z: PlacePlan) => a.item_id === z.item_id && a.kind === z.kind && a.place === z.place;
    const after = mergePlans(before, ids, places, patch);
    const given = new Map<number, string>();
    for (const item of items) for (const at of places) {
      const spot = { item_id: item.id, ...at, owner_id: null, due: null };
      const old = before.find((x) => same(x, spot)), now = after.find((x) => same(x, spot));
      const ownerChanged = (old?.owner_id ?? null) !== (now?.owner_id ?? null), dueChanged = (old?.due ?? null) !== (now?.due ?? null);
      if (!ownerChanged && !dueChanged) continue;
      if (now) {
        await c.query(`INSERT INTO wm_rollout_plan (item_id, kind, place, owner_id, due, updated_by) VALUES ($1, $2, $3, $4, $5, $6)
                       ON CONFLICT (item_id, kind, place) DO UPDATE SET owner_id = EXCLUDED.owner_id, due = EXCLUDED.due, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
          [item.id, at.kind, at.place, now.owner_id, now.due, user.id]);
      } else await c.query('DELETE FROM wm_rollout_plan WHERE item_id = $1 AND kind = $2 AND place = $3', [item.id, at.kind, at.place]);
      const said = [ownerChanged && `owner to ${now?.owner_id ? names.get(now.owner_id) : 'the default'}`, dueChanged && `due date to ${now?.due ?? 'the default'}`].filter(Boolean).join(' and ');
      await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)',
        [boardId, item.id, user.id, `${user.name} changed the ${at.place}${at.kind === 'region' ? ' region' : ''} ${said}`]);
      if (ownerChanged && now?.owner_id && now.owner_id !== user.id) given.set(item.id, item.name);
    }
    // One notification, however many tasks they were given.
    if (given.size && patch.owner_id) {
      const [first] = given;
      const where = places.length === 1 ? places[0].place : `${places.length} places`;
      await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)', given.size === 1
        ? [patch.owner_id, first[0], boardId, `${user.name} made you the owner of "${first[1]}" at ${where}`]
        : [patch.owner_id, null, boardId, `${user.name} made you the owner of ${given.size} clinic tasks at ${where} in ${board.name}`]);
    }
    return json({ ok: true });
  });
});
