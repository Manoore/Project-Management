import { q, tx } from '@/lib/db';
import { body, id, json, route, text, HttpError } from '@/lib/api';
import { cleanValue, describeValue, loadBoard, notifyNewAssignees, notifyUnblocked, runAutomations, syncDoneAt, userNames } from '@/lib/board-logic';
import { afterStatusChange, cleanHandoffPlan } from '@/lib/handoffs';
import { getSettings } from '@/lib/auth';
import { routeAllows } from '@/lib/handoff-access';
import { trashItems } from '@/lib/trash';
import { refreshAutoMeasures } from '@/lib/scorecards';
import { cleanRepeat } from '@/lib/repeat';
import { alertStuck } from '@/lib/stuck';
import { itemState } from '@/lib/health';
import { REPEATS } from '@/lib/types';
import type { Activity, Item, Update } from '@/lib/types';

const ITEM_COLS = 'id, board_id, group_id, name, position, values, handoff, depends_on, repeat, per_clinic, clinic_scope, clinic_marker, parent_id, created_at, updated_at, (SELECT COUNT(*) FROM wm_updates u WHERE u.item_id = wm_items.id) AS update_count';

export const GET = route(async (_req, _u, p) => {
  const itemId = id(p.id);
  const [item] = await q<Item>(`SELECT ${ITEM_COLS} FROM wm_items WHERE id = $1`, [itemId]);
  if (!item) throw new HttpError(404, 'Task not found');
  const [updates, activity] = await Promise.all([
    q<Update>('SELECT id, item_id, user_id, body, created_at FROM wm_updates WHERE item_id = $1 ORDER BY created_at DESC, id DESC', [itemId]),
    q<Activity>('SELECT id, item_id, user_id, text, created_at FROM wm_activity WHERE item_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100', [itemId]),
  ]);
  return json({ item, updates, activity });
});

export const PATCH = route(async (req, user, p) => {
  const itemId = id(p.id);
  const b = await body(req);
  const stuckNote = typeof b.stuck_note === 'string' ? b.stuck_note.trim().slice(0, 1000) : '';
  const item = await tx(async (c) => {
    const cur = (await c.query<Item>('SELECT * FROM wm_items WHERE id = $1 FOR UPDATE', [itemId])).rows[0];
    if (!cur) throw new HttpError(404, 'Task not found');
    const board = await loadBoard(cur.board_id, c);
    const log = (t: string) => c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1,$2,$3,$4)', [board.id, itemId, user.id, t]);
    if (b.name !== undefined) {
      const name = text(b.name, 'Task name', 255);
      if (name !== cur.name) { await c.query('UPDATE wm_items SET name = $1, updated_at = NOW() WHERE id = $2', [name, itemId]); await log(`${user.name} renamed this task to "${name}"`); }
      cur.name = name;
    }
    if (b.group_id !== undefined && Number(b.group_id) !== cur.group_id) {
      if (cur.parent_id) throw new HttpError(400, 'A subtask stays in its parent task\'s phase. Move the parent task instead.');
      const g = (await c.query<{ title: string }>('SELECT title FROM wm_groups WHERE id = $1 AND board_id = $2', [id(b.group_id), board.id])).rows[0];
      if (!g) throw new HttpError(404, 'Group not found');
      // Subtasks always sit in their parent's phase.
      await c.query('UPDATE wm_items SET group_id = $1, updated_at = NOW() WHERE id = $2 OR parent_id = $2', [Number(b.group_id), itemId]);
      await log(`${user.name} moved this task to ${g.title}`);
      cur.group_id = Number(b.group_id);
    }
    if (b.handoff !== undefined) {
      const plan = cleanHandoffPlan(b.handoff);
      if (plan) {
        // Admin → Handoffs can limit which teams hand work to which.
        const { handoffAccess } = await getSettings();
        const from = user.department || board.overview?.department || '';
        if (!routeAllows(handoffAccess, from, plan.to_team)) {
          throw new HttpError(400, plan.to_team ? `${from || 'Your department'} can't hand work to ${plan.to_team}. An admin sets the routes in Admin → Handoffs.` : 'Pick the department that confirms it');
        }
      }
      await c.query('UPDATE wm_items SET handoff = $1 WHERE id = $2', [plan ? JSON.stringify(plan) : null, itemId]);
      await log(plan ? `${user.name} set this task to need confirmation: ${plan.ask}` : `${user.name} removed the confirmation step`);
    }
    if (b.repeat !== undefined) {
      const r = cleanRepeat(b.repeat);
      if (r !== (cur.repeat ?? null)) {
        await c.query('UPDATE wm_items SET repeat = $1, updated_at = NOW() WHERE id = $2', [r, itemId]);
        await log(r ? `${user.name} set this task to repeat ${REPEATS.find((x) => x.id === r)!.label.toLowerCase()}` : `${user.name} stopped this task repeating`);
      }
    }
    if (b.per_clinic !== undefined) {
      const on = b.per_clinic === true;
      if (on !== !!cur.per_clinic) {
        await c.query('UPDATE wm_items SET per_clinic = $1, updated_at = NOW() WHERE id = $2', [on, itemId]);
        await log(on ? `${user.name} set this task to be tracked at each clinic` : `${user.name} stopped tracking this task at each clinic`);
      }
    }
    if (b.clinic_marker !== undefined) {
      const m = b.clinic_marker === 'lead' ? 'lead' : null;
      if (m !== (cur.clinic_marker ?? null)) {
        await c.query('UPDATE wm_items SET clinic_marker = $1, updated_at = NOW() WHERE id = $2', [m, itemId]);
        await log(m ? `${user.name} set clinic leads to mark this task done, with regional managers confirming` : `${user.name} set regional managers to mark this task done`);
      }
    }
    if (b.clinic_scope !== undefined) {
      const list = (v: unknown, max: number) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x ?? '').trim().slice(0, max)).filter(Boolean))].slice(0, 200);
      const raw = (b.clinic_scope ?? {}) as { regions?: unknown; locations?: unknown };
      const sc = { regions: list(raw.regions, 60), locations: list(raw.locations, 80) };
      const next = sc.regions.length || sc.locations.length ? sc : null;
      await c.query('UPDATE wm_items SET clinic_scope = $1, updated_at = NOW() WHERE id = $2', [next ? JSON.stringify(next) : null, itemId]);
      await log(next ? `${user.name} set this task for ${[...sc.regions.map((r) => `${r} region`), ...sc.locations].join(', ')}` : `${user.name} set this task for every clinic in the project`);
    }
    if (b.depends_on !== undefined) {
      if (!Array.isArray(b.depends_on) || b.depends_on.length > 20) throw new HttpError(400, 'Up to 20 linked steps');
      const want = [...new Set((b.depends_on as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n !== itemId))];
      // One change to a project's linked steps at a time, so two edits can't together make a loop.
      await c.query('SELECT 1 FROM wm_boards WHERE id = $1 FOR UPDATE', [board.id]);
      const all = (await c.query<{ id: number; name: string; depends_on: number[] }>('SELECT id, name, depends_on FROM wm_items WHERE board_id = $1', [board.id])).rows;
      const byId = new Map(all.map((r) => [r.id, r]));
      if (want.some((w) => !byId.has(w))) throw new HttpError(400, 'A task can only wait on tasks in the same project');
      // No loops: none of the tasks this one waits on may (through others) wait on this one.
      const seen = new Set<number>(); const stack = [...want];
      while (stack.length) {
        const n = stack.pop()!;
        if (n === itemId) throw new HttpError(400, 'That would make the tasks wait on each other');
        if (seen.has(n)) continue; seen.add(n); stack.push(...(byId.get(n)?.depends_on ?? []));
      }
      const before = new Set(cur.depends_on ?? []);
      if (want.length !== before.size || want.some((w) => !before.has(w))) {
        await c.query('UPDATE wm_items SET depends_on = $1, updated_at = NOW() WHERE id = $2', [want, itemId]);
        const added = want.filter((w) => !before.has(w)).map((w) => `"${byId.get(w)!.name}"`);
        await log(added.length ? `${user.name} set this task to wait on ${added.join(', ')}` : `${user.name} changed the steps this task waits on`);
      }
    }
    if (typeof b.position === 'number' && Number.isFinite(b.position)) {
      await c.query('UPDATE wm_items SET position = $1 WHERE id = $2', [b.position, itemId]);
    }
    if (b.values && typeof b.values === 'object') {
      const names = await userNames(c);
      for (const [colId, raw] of Object.entries(b.values as Record<string, unknown>)) {
        const col = board.columns.find((x) => x.id === colId);
        if (!col) throw new HttpError(400, 'Unknown column');
        const after = cleanValue(col, raw);
        const latest = (await c.query<Item>('SELECT * FROM wm_items WHERE id = $1', [itemId])).rows[0];
        const before = latest.values[colId] ?? null;
        if (JSON.stringify(before) === JSON.stringify(after)) continue;
        const values = { ...latest.values, [colId]: after };
        await c.query('UPDATE wm_items SET values = $1, updated_at = NOW() WHERE id = $2', [JSON.stringify(values), itemId]);
        await log(`${user.name} changed ${col.title} from ${describeValue(col, before, names)} to ${describeValue(col, after, names)}`);
        const updated = { ...latest, values };
        await notifyNewAssignees(c, board, updated, col, before, after, user.id, user.name);
        await runAutomations(c, board, updated, { type: 'changed', columnId: colId, before, after }, user.id);
        await afterStatusChange(c, board, updated, colId, before, user.id, user.name);
      }
      await syncDoneAt(c, board, [itemId]);
      if (!(cur as Item & { done_at?: string | null }).done_at) await notifyUnblocked(c, board, itemId, user.id);
    }
    const saved = (await c.query<Item>(`SELECT ${ITEM_COLS} FROM wm_items WHERE id = $1`, [itemId])).rows[0];
    // Newly stuck, or already stuck and asking for help again: tell the person who can unblock it.
    if (b.values === undefined || !itemState(board.columns, saved).blocked) return saved;
    if (itemState(board.columns, cur).blocked && b.stuck_note === undefined) return saved;
    const told = await alertStuck(c, board, saved, user, stuckNote);
    if (stuckNote) {
      await c.query('INSERT INTO wm_updates (item_id, user_id, body) VALUES ($1, $2, $3)', [itemId, user.id, `Stuck: ${stuckNote}`]);
      saved.update_count = Number(saved.update_count ?? 0) + 1;
      // The others on the task hear about the note too, as with any update.
      const others = new Set(board.columns.filter((x) => x.type === 'person').flatMap((x) => (saved.values[x.id] as number[] | null) ?? []));
      others.delete(user.id);
      if (told) others.delete(told.id);
      for (const u of others) await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)',
        [u, itemId, board.id, `${user.name} posted an update on "${saved.name}"`]);
    }
    return { ...saved, stuck_told: told?.name ?? null };
  });
  if (b.values !== undefined) await refreshAutoMeasures(item.board_id);
  return json(item);
});

/** The task and its subtasks go to the trash, where an admin can restore them for 30 days. */
export const DELETE = route(async (_req, user, p) => {
  const [it] = await q<{ board_id: number }>('SELECT board_id FROM wm_items WHERE id = $1', [id(p.id)]);
  if (!it || !(await tx((c) => trashItems(c, [id(p.id)], user)))) throw new HttpError(404, 'Task not found');
  await refreshAutoMeasures(it.board_id);
  return json({ ok: true });
});
