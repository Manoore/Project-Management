// Which projects a person can open when an admin limits projects by department.
import { q } from './db';
import { HttpError } from './api';
import type { User } from './types';

type Viewer = Pick<User, 'id' | 'role' | 'department' | 'limited'>;

/**
 * The projects this person can open, or null for all of them (admins, and everyone while the limit is off).
 * Someone who is limited sees their department's projects, plus any they own, sponsor, report a measure for,
 * own a phase in, have a task or a handoff in, or run a clinic or region of.
 */
export async function openBoards(user: Viewer, only?: number[]): Promise<Set<number> | null> {
  if (!user.limited) return null;
  const rows = await q<{ id: number }>(
    `SELECT b.id FROM wm_boards b WHERE ($3::int[] IS NULL OR b.id = ANY($3)) AND (
       ($2 <> '' AND lower(btrim(COALESCE(b.overview->>'department', ''))) = lower(btrim($2)))
       OR b.overview->>'owner_id' = $1::text OR b.overview->>'sponsor_id' = $1::text
       OR b.overview->'measures' @> jsonb_build_array(jsonb_build_object('owner_id', $1::int))
       OR EXISTS (SELECT 1 FROM wm_groups g WHERE g.board_id = b.id AND g.owner_id = $1::int)
       OR EXISTS (SELECT 1 FROM wm_items i CROSS JOIN LATERAL jsonb_array_elements(b.columns) c
                  WHERE i.board_id = b.id AND c->>'type' = 'person' AND i.values->(c->>'id') @> to_jsonb($1::int))
       OR EXISTS (SELECT 1 FROM wm_rollout_plan p JOIN wm_items i ON i.id = p.item_id WHERE i.board_id = b.id AND p.owner_id = $1::int)
       OR EXISTS (SELECT 1 FROM wm_handoffs h WHERE h.board_id = b.id AND h.status = 'open' AND (h.to_user = $1::int OR h.from_user = $1::int))
       OR (EXISTS (SELECT 1 FROM wm_items i WHERE i.board_id = b.id AND i.per_clinic)
           AND EXISTS (SELECT 1 FROM wm_settings s CROSS JOIN LATERAL jsonb_array_elements(s.value) l
                       WHERE s.key = 'locations' AND COALESCE(b.overview->'locations', '[]') ? (l->>'name')
                         AND (l->>'lead_id' = $1::text OR (SELECT m.value->>COALESCE(NULLIF(l->>'region', ''), 'Other') FROM wm_settings m WHERE m.key = 'regionManagers') = $1::text)))
     )`, [user.id, user.department, only ?? null]);
  return new Set(rows.map((r) => r.id));
}

/** Stops someone who can't open every one of these projects. Projects that don't exist are left to the caller. */
export async function requireBoards(user: Viewer, ids: number[]) {
  if (!user.limited || !ids.length) return;
  const open = (await openBoards(user, ids))!;
  const there = await q<{ id: number }>('SELECT id FROM wm_boards WHERE id = ANY($1)', [ids]);
  if (there.some((b) => !open.has(b.id))) throw new HttpError(403, 'This project is limited to its department. Ask an admin or the project owner for access.');
}

export async function boardsOfItems(ids: number[]) {
  return (await q<{ board_id: number }>('SELECT DISTINCT board_id FROM wm_items WHERE id = ANY($1)', [ids])).map((r) => r.board_id);
}

/** The table that says which project an address such as /api/items/12 belongs to. */
const OWNER: Record<string, string> = { groups: 'wm_groups', items: 'wm_items', reviews: 'wm_reviews', handoffs: 'wm_handoffs' };

/** Every address that names a project, or a phase, task, review or handoff in one, is checked here before its handler runs. */
export async function requireAddress(user: Viewer, path: string) {
  if (!user.limited) return;
  const m = /^\/api\/(boards|scorecards|groups|items|reviews|handoffs)\/(\d{1,9})(?:\/|$)/.exec(path);
  if (!m) return;
  const n = Number(m[2]);
  await requireBoards(user, OWNER[m[1]] ? (await q<{ board_id: number }>(`SELECT board_id FROM ${OWNER[m[1]]} WHERE id = $1`, [n])).map((r) => r.board_id) : [n]);
}
