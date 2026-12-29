// Deleted departments, projects, phases and tasks go to a trash for 30 days, so an admin can bring them back.
// Each entry keeps a copy of every row the delete removes, and restoring puts those rows back with their own ids.
import type { PoolClient } from 'pg';
import { q, tx } from './db';
import { HttpError } from './api';
import { canManageProject } from './permissions';
import type { User } from './types';

export const TRASH_DAYS = 30;

/** Tables in the order their rows can go back in: each one's parents come before it. */
const ORDER = ['wm_workspaces', 'wm_dashboards', 'wm_boards', 'wm_groups', 'wm_items', 'wm_updates', 'wm_activity',
  'wm_automations', 'wm_handoffs', 'wm_rollout', 'wm_rollout_plan', 'wm_scores', 'wm_reviews'] as const;
type Table = (typeof ORDER)[number];
type Row = Record<string, unknown>;
export type Bundle = Partial<Record<Table, Row[]>> & {
  /** Handoffs that stay behind but point at a deleted confirmation task: relinked on restore. */
  confirm_links?: { handoff: number; item: number }[];
};

/** Columns that point at a person, cleared on restore when that person has since been removed. */
const PEOPLE: Partial<Record<Table, string[]>> = {
  wm_groups: ['owner_id'], wm_items: ['created_by'], wm_updates: ['user_id'], wm_activity: ['user_id'],
  wm_handoffs: ['from_user', 'to_user', 'resolved_by'], wm_rollout: ['updated_by'], wm_rollout_plan: ['owner_id', 'updated_by'], wm_scores: ['updated_by'], wm_reviews: ['decided_by'],
};

export type TrashKind = 'department' | 'project' | 'phase' | 'tasks';
export interface TrashEntry {
  id: number; kind: TrashKind; name: string; detail: string; deleted_by: number | null; deleted_by_name: string; deleted_at: string; expires_at: string;
}

async function rows(c: PoolClient, table: Table, where: string, params: unknown[]): Promise<Row[]> {
  const r = await c.query<{ rows: Row[] }>(`SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) AS rows FROM ${table} t WHERE ${where}`, params);
  return r.rows[0].rows;
}

function merge(into: Bundle, from: Bundle) {
  for (const t of ORDER) if (from[t]?.length) into[t] = [...(into[t] ?? []), ...from[t]!];
  if (from.confirm_links?.length) into.confirm_links = [...(into.confirm_links ?? []), ...from.confirm_links];
  return into;
}

/** Every row that goes when these projects are deleted. */
async function captureBoards(c: PoolClient, boardIds: number[]): Promise<Bundle> {
  if (!boardIds.length) return {};
  const items = await rows(c, 'wm_items', 'board_id = ANY($1)', [boardIds]);
  const itemIds = items.map((i) => i.id as number);
  return {
    wm_boards: await rows(c, 'wm_boards', 'id = ANY($1)', [boardIds]),
    wm_groups: await rows(c, 'wm_groups', 'board_id = ANY($1)', [boardIds]),
    wm_items: items,
    wm_updates: await rows(c, 'wm_updates', 'item_id = ANY($1)', [itemIds]),
    wm_activity: await rows(c, 'wm_activity', 'board_id = ANY($1)', [boardIds]),
    wm_automations: await rows(c, 'wm_automations', 'board_id = ANY($1)', [boardIds]),
    wm_handoffs: await rows(c, 'wm_handoffs', 'board_id = ANY($1)', [boardIds]),
    wm_rollout: await rows(c, 'wm_rollout', 'item_id = ANY($1)', [itemIds]),
    wm_rollout_plan: await rows(c, 'wm_rollout_plan', 'item_id = ANY($1)', [itemIds]),
    wm_scores: await rows(c, 'wm_scores', 'board_id = ANY($1)', [boardIds]),
    wm_reviews: await rows(c, 'wm_reviews', 'board_id = ANY($1)', [boardIds]),
  };
}

/** Every row that goes when these tasks (and their subtasks) are deleted. */
async function captureItems(c: PoolClient, itemIds: number[]): Promise<Bundle> {
  const items = await rows(c, 'wm_items', 'id = ANY($1) OR parent_id = ANY($1)', [itemIds]);
  const ids = items.map((i) => i.id as number);
  const links = (await c.query<{ handoff: number; item: number }>(
    'SELECT id AS handoff, confirm_item_id AS item FROM wm_handoffs WHERE confirm_item_id = ANY($1) AND NOT (item_id = ANY($1))', [ids])).rows;
  return {
    confirm_links: links,
    wm_items: items,
    wm_updates: await rows(c, 'wm_updates', 'item_id = ANY($1)', [ids]),
    wm_activity: await rows(c, 'wm_activity', 'item_id = ANY($1)', [ids]),
    wm_handoffs: await rows(c, 'wm_handoffs', 'item_id = ANY($1)', [ids]),
    wm_rollout: await rows(c, 'wm_rollout', 'item_id = ANY($1)', [ids]),
    wm_rollout_plan: await rows(c, 'wm_rollout_plan', 'item_id = ANY($1)', [ids]),
  };
}

async function save(c: PoolClient, user: User, kind: TrashKind, name: string, detail: string, data: Bundle, ref: { workspace_id?: number | null; board_id?: number | null }) {
  await c.query(
    `INSERT INTO wm_trash (kind, name, detail, workspace_id, board_id, deleted_by, deleted_by_name, data) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [kind, name.slice(0, 255), detail.slice(0, 500), ref.workspace_id ?? null, ref.board_id ?? null, user.id, user.name, JSON.stringify(data)]);
  await audit(c, user, 'deleted', `${kindName(kind, (data.wm_items ?? []).length)} "${name}"${detail ? ` (${detail})` : ''}`);
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function kindName(kind: TrashKind, n: number) {
  return kind === 'department' ? 'department' : kind === 'project' ? 'project' : kind === 'phase' ? 'phase' : n === 1 ? 'task' : 'tasks';
}

/** Records who did what, in a log that outlives the things it talks about. */
export async function audit(c: PoolClient | null, user: Pick<User, 'id' | 'name'>, action: string, detail: string) {
  const sql = 'INSERT INTO wm_audit (user_id, user_name, action, detail) VALUES ($1, $2, $3, $4)';
  const params = [user.id, user.name, action, detail.slice(0, 1000)];
  if (c) await c.query(sql, params); else await q(sql, params);
}

export async function trashDepartment(c: PoolClient, wsId: number, user: User) {
  const ws = (await c.query<{ id: number; name: string }>('SELECT id, name FROM wm_workspaces WHERE id = $1 FOR UPDATE', [wsId])).rows[0];
  if (!ws) throw new HttpError(404, 'Department not found');
  const boardIds = (await c.query<{ id: number }>('SELECT id FROM wm_boards WHERE workspace_id = $1', [wsId])).rows.map((r) => r.id);
  const data = merge({
    wm_workspaces: await rows(c, 'wm_workspaces', 'id = $1', [wsId]),
    wm_dashboards: await rows(c, 'wm_dashboards', 'workspace_id = $1', [wsId]),
  }, await captureBoards(c, boardIds));
  await save(c, user, 'department', ws.name, `${plural(boardIds.length, 'project')}, ${plural(data.wm_items?.length ?? 0, 'task')}`, data, { workspace_id: wsId });
  await c.query('DELETE FROM wm_workspaces WHERE id = $1', [wsId]);
}

export async function trashProject(c: PoolClient, boardId: number, user: User) {
  const b = (await c.query<{ id: number; name: string; workspace_id: number }>('SELECT id, name, workspace_id FROM wm_boards WHERE id = $1 FOR UPDATE', [boardId])).rows[0];
  if (!b) throw new HttpError(404, 'Project not found');
  const data = await captureBoards(c, [boardId]);
  await save(c, user, 'project', b.name, plural(data.wm_items?.length ?? 0, 'task'), data, { workspace_id: b.workspace_id, board_id: boardId });
  await c.query('DELETE FROM wm_boards WHERE id = $1', [boardId]);
}

export async function trashPhase(c: PoolClient, groupId: number, user: User) {
  const g = (await c.query<{ id: number; title: string; board_id: number; board_name: string }>(
    'SELECT g.id, g.title, g.board_id, b.name AS board_name FROM wm_groups g JOIN wm_boards b ON b.id = g.board_id WHERE g.id = $1 FOR UPDATE OF g', [groupId])).rows[0];
  if (!g) throw new HttpError(404, 'Phase not found');
  const itemIds = (await c.query<{ id: number }>('SELECT id FROM wm_items WHERE group_id = $1', [groupId])).rows.map((r) => r.id);
  const data = merge({ wm_groups: await rows(c, 'wm_groups', 'id = $1', [groupId]) }, itemIds.length ? await captureItems(c, itemIds) : {});
  await save(c, user, 'phase', g.title, `in ${g.board_name}, ${plural(data.wm_items?.length ?? 0, 'task')}`, data, { board_id: g.board_id });
  await c.query('DELETE FROM wm_groups WHERE id = $1', [groupId]);
}

/** Moves tasks to the trash, one entry per project they belong to. Returns how many went. */
export async function trashItems(c: PoolClient, itemIds: number[], user: User) {
  const found = (await c.query<{ id: number; name: string; board_id: number; board_name: string; workspace_id: number }>(
    `SELECT i.id, i.name, i.board_id, b.name AS board_name, b.workspace_id FROM wm_items i JOIN wm_boards b ON b.id = i.board_id
     WHERE i.id = ANY($1) ORDER BY i.id FOR UPDATE OF i`, [itemIds])).rows;
  const byBoard = new Map<number, typeof found>();
  for (const f of found) byBoard.set(f.board_id, [...(byBoard.get(f.board_id) ?? []), f]);
  for (const list of byBoard.values()) {
    const ids = list.map((f) => f.id);
    const data = await captureItems(c, ids);
    const n = data.wm_items?.length ?? 0;
    const name = list.length === 1 ? list[0].name : `${plural(list.length, 'task')}`;
    const subs = n - list.length;
    await save(c, user, 'tasks', name, `in ${list[0].board_name}${subs ? `, with ${plural(subs, 'subtask')}` : ''}`, data, { workspace_id: list[0].workspace_id, board_id: list[0].board_id });
    await c.query('DELETE FROM wm_items WHERE id = ANY($1)', [ids]);
  }
  return found.length;
}

export async function listTrash(): Promise<TrashEntry[]> {
  return q<TrashEntry>(
    `SELECT id, kind, name, detail, deleted_by, deleted_by_name, deleted_at, deleted_at + make_interval(days => $1) AS expires_at
     FROM wm_trash ORDER BY deleted_at DESC, id DESC LIMIT 500`, [TRASH_DAYS]);
}

/** Puts a trash entry's rows back, then removes it from the trash. */
export async function restoreTrash(trashId: number, user: User) {
  return tx(async (c) => {
    const t = (await c.query<{ id: number; kind: TrashKind; name: string; data: Bundle }>('SELECT id, kind, name, data FROM wm_trash WHERE id = $1 FOR UPDATE', [trashId])).rows[0];
    if (!t) throw new HttpError(404, 'That is no longer in the trash');
    const data = t.data;
    const exists = async (table: string, ids: unknown[]) => new Set((await c.query<{ id: number }>(`SELECT id FROM ${table} WHERE id = ANY($1)`, [ids])).rows.map((r) => r.id));

    // What the entry hangs from must still be there.
    if (data.wm_boards?.length && !data.wm_workspaces?.length) {
      const ws = await exists('wm_workspaces', data.wm_boards.map((b) => b.workspace_id));
      if (data.wm_boards.some((b) => !ws.has(b.workspace_id as number))) throw new HttpError(409, 'Its department was deleted too. Restore the department first.');
    }
    const hangers = [...(data.wm_groups ?? []), ...(data.wm_items ?? [])];
    if (!data.wm_boards?.length && hangers.length) {
      const boards = await exists('wm_boards', hangers.map((i) => i.board_id));
      if (hangers.some((i) => !boards.has(i.board_id as number))) throw new HttpError(409, 'Its project was deleted too. Restore the project first.');
    }
    // Tasks whose phase has since gone land in the project's first phase; subtasks whose parent has gone become tasks.
    if (data.wm_items?.length && !data.wm_boards?.length) {
      const restoringGroups = new Set((data.wm_groups ?? []).map((g) => g.id as number));
      const live = await exists('wm_groups', data.wm_items.map((i) => i.group_id));
      const restoringItems = new Set(data.wm_items.map((i) => i.id as number));
      const liveParents = await exists('wm_items', data.wm_items.map((i) => i.parent_id).filter(Boolean));
      for (const i of data.wm_items) {
        const gid = i.group_id as number;
        if (!restoringGroups.has(gid) && !live.has(gid)) {
          const first = (await c.query<{ id: number }>('SELECT id FROM wm_groups WHERE board_id = $1 ORDER BY position, id LIMIT 1', [i.board_id])).rows[0];
          if (!first) throw new HttpError(409, 'Its project has no phases left. Add a phase, then restore.');
          i.group_id = first.id;
        }
        const pid = i.parent_id as number | null;
        if (pid && !restoringItems.has(pid) && !liveParents.has(pid)) i.parent_id = null;
      }
      // A subtask goes into its parent's phase, whether the parent comes back with it or stayed (and may have moved).
      const groupOf = new Map<number, unknown>((await c.query<{ id: number; group_id: number }>('SELECT id, group_id FROM wm_items WHERE id = ANY($1)',
        [data.wm_items.map((i) => i.parent_id).filter(Boolean)])).rows.map((r) => [r.id, r.group_id]));
      for (const i of data.wm_items) groupOf.set(i.id as number, i.group_id);
      for (const i of data.wm_items) if (i.parent_id && groupOf.has(i.parent_id as number)) i.group_id = groupOf.get(i.parent_id as number);
    }
    // People removed since the delete are cleared from what they did, as they are on live data.
    const people = new Set((await c.query<{ id: number }>('SELECT id FROM wm_users')).rows.map((r) => r.id));
    const allItems = new Set([...(data.wm_items ?? []).map((i) => i.id as number)]);
    const liveConfirm = await exists('wm_items', (data.wm_handoffs ?? []).map((h) => h.confirm_item_id).filter(Boolean));
    const liveRepeats = await exists('wm_items', (data.wm_items ?? []).map((i) => i.repeated_to).filter(Boolean));
    for (const table of ORDER) {
      const list = data[table];
      if (!list?.length) continue;
      for (const r of list) {
        for (const col of PEOPLE[table] ?? []) if (r[col] != null && !people.has(r[col] as number)) r[col] = null;
        // Person columns hold arrays of people: drop anyone removed since, as removal does on live tasks.
        if (table === 'wm_items' && r.values && typeof r.values === 'object') {
          for (const [k, v] of Object.entries(r.values as Record<string, unknown>)) {
            if (Array.isArray(v) && v.every((x) => typeof x === 'number')) (r.values as Record<string, unknown>)[k] = v.filter((x) => people.has(x));
          }
        }
        // A repeating task's link to its next copy is dropped when that copy is gone.
        if (table === 'wm_items' && r.repeated_to && !allItems.has(r.repeated_to as number) && !liveRepeats.has(r.repeated_to as number)) r.repeated_to = null;
        if (table === 'wm_handoffs' && r.confirm_item_id && !allItems.has(r.confirm_item_id as number) && !liveConfirm.has(r.confirm_item_id as number)) r.confirm_item_id = null;
      }
      // Parents before their subtasks.
      const sorted = table === 'wm_items' ? [...list].sort((a, b) => Number(!!a.parent_id) - Number(!!b.parent_id)) : list;
      // Only the columns the entry has: a column added since the delete takes its default.
      const have = new Set(sorted.flatMap((r) => Object.keys(r)));
      const cols = (await c.query<{ column_name: string }>(
        'SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1', [table])).rows
        .map((r) => r.column_name).filter((n) => have.has(n)).map((n) => `"${n}"`).join(', ');
      await c.query(`INSERT INTO ${table} (${cols}) SELECT ${cols} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb) ON CONFLICT DO NOTHING`, [JSON.stringify(sorted)]);
    }
    // Handoffs that stayed behind get their confirmation task back, so finishing it closes them again.
    for (const l of data.confirm_links ?? []) {
      await c.query('UPDATE wm_handoffs SET confirm_item_id = $1 WHERE id = $2 AND confirm_item_id IS NULL', [l.item, l.handoff]);
    }
    const label = t.kind === 'tasks' ? (data.wm_items?.length === 1 ? 'task' : 'tasks') : t.kind;
    for (const i of (data.wm_items ?? []).filter((x) => !x.parent_id).slice(0, 200)) {
      await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)', [i.board_id, i.id, user.id, `${user.name} restored this task from the trash`]);
    }
    await c.query('DELETE FROM wm_trash WHERE id = $1', [trashId]);
    await audit(c, user, 'restored', `${label} "${t.name}" from the trash`);
    return { kind: t.kind, board_id: (data.wm_boards?.[0]?.id ?? data.wm_items?.[0]?.board_id ?? null) as number | null };
  });
}

/** Empties trash entries older than 30 days. Runs with the daily rules. */
export async function purgeTrash() {
  await q('DELETE FROM wm_trash WHERE deleted_at < NOW() - make_interval(days => $1)', [TRASH_DAYS]);
}

export function requireManage(user: Pick<User, 'id' | 'role'>, ownerId: number | null | undefined, what: string) {
  if (!canManageProject(user, ownerId)) throw new HttpError(403, `Only the project owner or an admin can ${what}.`);
}
