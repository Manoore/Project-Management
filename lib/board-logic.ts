import type { PoolClient } from 'pg';
import { q, one, tx } from './db';
import { HttpError } from './api';
import { addDaysISO, itemState, todayISO } from './health';
import {
  PALETTE, PRIORITY_LABELS, STATUS_LABELS,
  EMPTY_OVERVIEW, MAX_COLUMN_WIDTH, MEASURE_SOURCES,
  type Automation, type Board, type Measure, type Overview, type CellValue, type Column, type ColumnType, type Item, type Label,
} from './types';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES: ColumnType[] = ['status', 'priority', 'person', 'date', 'timeline', 'text', 'numbers', 'checkbox'];

export function newId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Validates a full column list sent by the browser. */
export function cleanColumns(input: unknown): Column[] {
  if (!Array.isArray(input) || input.length > 40) throw new HttpError(400, 'Invalid columns');
  const seen = new Set<string>();
  const cols = input.map((raw) => {
    const c = raw as Partial<Column>;
    if (typeof c.id !== 'string' || !/^[a-z0-9_]{1,40}$/i.test(c.id) || seen.has(c.id)) throw new HttpError(400, 'Invalid column id');
    seen.add(c.id);
    if (!TYPES.includes(c.type as ColumnType)) throw new HttpError(400, 'Invalid column type');
    const title = String(c.title ?? '').trim().slice(0, 60) || 'Column';
    const col: Column = { id: c.id, title, type: c.type as ColumnType };
    if (typeof c.width === 'number') col.width = Math.max(80, Math.min(MAX_COLUMN_WIDTH, Math.round(c.width)));
    if (c.type === 'status' || c.type === 'priority') {
      const labels = Array.isArray(c.labels) ? c.labels : [];
      col.labels = labels.slice(0, 30).map((l: Label) => ({
        id: String(l.id).slice(0, 40), label: String(l.label ?? '').slice(0, 40),
        color: /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : PALETTE[11], ...(l.done ? { done: true } : {}),
        ...(c.type === 'status' && typeof l.blocked === 'boolean' ? { blocked: l.blocked } : {}),
      }));
    }
    if (c.type === 'numbers' && typeof c.unit === 'string') col.unit = c.unit.slice(0, 6);
    if (c.type === 'numbers' && (c.role === 'estimate' || c.role === 'actual')) col.role = c.role;
    if (c.type === 'date' && c.role === 'due') col.role = 'due';
    return col;
  });
  // Only one date column can be the due date.
  let due = false;
  for (const c of cols) if (c.role === 'due') { if (due) delete c.role; due = true; }
  return cols;
}

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const uid = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : null);
const day = (v: unknown) => (typeof v === 'string' && DATE.test(v) ? v : '');

/** Validates the project overview sent by the browser. */
export function cleanOverview(input: unknown): Overview {
  if (!input || typeof input !== 'object') throw new HttpError(400, 'Invalid project details');
  const o = input as Partial<Overview>;
  const measures = Array.isArray(o.measures) ? o.measures : [];
  if (measures.length > 12) throw new HttpError(400, 'Up to 12 success measures');
  return {
    goal: str(o.goal, 120), department: str(o.department, 60),
    owner_id: uid(o.owner_id), sponsor_id: uid(o.sponsor_id),
    start: day(o.start), go_live: day(o.go_live),
    score_items: Array.isArray(o.score_items) ? [...new Set(o.score_items.map((l) => str(l, 160)).filter(Boolean))].slice(0, 20) : [],
    locations: Array.isArray(o.locations) ? [...new Set(o.locations.map((l) => str(l, 80)).filter(Boolean))].slice(0, 200) : [],
    scope: (['company', 'region', 'clinic'] as const).find((x) => x === o.scope) ?? '',
    regions: Array.isArray(o.regions) ? [...new Set(o.regions.map((r) => str(r, 60)).filter(Boolean))].slice(0, 50) : [],
    compliance_goal: Number.isInteger(o.compliance_goal) && (o.compliance_goal as number) >= 1 && (o.compliance_goal as number) <= 100 ? (o.compliance_goal as number) : 90,
    measures: measures.map((raw): Measure => {
      const m = raw as Partial<Measure>;
      const name = str(m.name, 80);
      if (!name) throw new HttpError(400, 'Each success measure needs a name');
      return {
        id: typeof m.id === 'string' && /^[a-z0-9_]{1,40}$/i.test(m.id) ? m.id : newId('m'), name,
        target: str(m.target, 40), baseline: str(m.baseline, 40), current: str(m.current, 40),
        frequency: m.frequency === 'weekly' || m.frequency === 'quarterly' ? m.frequency : 'monthly',
        owner_id: uid(m.owner_id),
        updated_at: typeof m.updated_at === 'string' && !Number.isNaN(Date.parse(m.updated_at)) ? m.updated_at : null,
        source: MEASURE_SOURCES.some((x) => x.id === m.source) ? m.source : '',
      };
    }),
  };
}

export function defaultColumn(type: ColumnType, title?: string): Column {
  const base = { id: newId('c'), title: title || TYPES_TITLE[type], type };
  if (type === 'status') return { ...base, labels: STATUS_LABELS.map((l) => ({ ...l })) };
  if (type === 'priority') return { ...base, labels: PRIORITY_LABELS.map((l) => ({ ...l })) };
  return base;
}
const TYPES_TITLE: Record<ColumnType, string> = {
  status: 'Status', priority: 'Priority', person: 'Owner', date: 'Due date', timeline: 'Timeline',
  text: 'Notes', numbers: 'Numbers', checkbox: 'Check',
};

/** Validates one cell value against its column. */
export function cleanValue(col: Column, v: unknown): CellValue {
  if (v === null || v === undefined || v === '') return null;
  switch (col.type) {
    case 'status':
    case 'priority':
      if (typeof v !== 'string' || !col.labels?.some((l) => l.id === v)) throw new HttpError(400, `Unknown label for ${col.title}`);
      return v;
    case 'person':
      if (!Array.isArray(v)) throw new HttpError(400, 'People must be a list');
      return [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
    case 'date':
      if (typeof v !== 'string' || !DATE.test(v)) throw new HttpError(400, 'Dates must be YYYY-MM-DD');
      return v;
    case 'timeline': {
      const t = v as { start?: unknown; end?: unknown };
      if (typeof t.start !== 'string' || typeof t.end !== 'string' || !DATE.test(t.start) || !DATE.test(t.end)) throw new HttpError(400, 'Timeline needs a start and end date');
      return t.start <= t.end ? { start: t.start, end: t.end } : { start: t.end, end: t.start };
    }
    case 'numbers': {
      const n = typeof v === 'number' ? v : Number(v);
      if (!Number.isFinite(n)) throw new HttpError(400, 'Not a number');
      return n;
    }
    case 'checkbox':
      return Boolean(v);
    default:
      return String(v).slice(0, 2000);
  }
}

export function describeValue(col: Column, v: CellValue, users: Map<number, string>): string {
  if (v === null || v === undefined || v === '') return 'empty';
  if (col.type === 'status' || col.type === 'priority') return col.labels?.find((l) => l.id === v)?.label || 'empty';
  if (col.type === 'person') return (v as number[]).map((id) => users.get(id) ?? 'someone').join(', ') || 'nobody';
  if (col.type === 'timeline') return `${(v as { start: string }).start} to ${(v as { end: string }).end}`;
  if (col.type === 'checkbox') return v ? 'checked' : 'unchecked';
  return String(v);
}

/** Pass the transaction client when inside tx(), so the lookup doesn't wait on a second pooled connection. */
/** Stamps when tasks became done, and clears it when they are reopened, so scores can tell on-time work from late work. */
export async function syncDoneAt(c: PoolClient, board: Pick<Board, 'id' | 'columns'>, itemIds: number[]) {
  const st = board.columns.find((x) => x.type === 'status');
  const done = st?.labels?.filter((l) => l.done).map((l) => l.id) ?? [];
  await c.query(`UPDATE wm_items SET done_at = CASE WHEN values->>$2::text = ANY($3::text[]) THEN COALESCE(done_at, NOW()) ELSE NULL END
                 WHERE board_id = $1 AND id = ANY($4::int[])`, [board.id, st?.id ?? '', done, itemIds]);
}

/** Call when a task has just become done. Tells the people on each task that waited on it and now has nothing left to wait for. */
export async function notifyUnblocked(c: PoolClient, board: Pick<Board, 'id' | 'columns'>, doneId: number, actorId: number) {
  const done = (await c.query<Item>('SELECT id, name, values FROM wm_items WHERE id = $1', [doneId])).rows[0];
  if (!done || !itemState(board.columns, done).done) return;
  const waiting = (await c.query<Item>('SELECT * FROM wm_items w WHERE w.board_id = $1 AND $2 = ANY(w.depends_on)', [board.id, doneId])).rows
    .filter((w) => !itemState(board.columns, w).done);
  const depIds = [...new Set(waiting.flatMap((w) => w.depends_on ?? []))];
  const deps = (await c.query<Item>('SELECT id, values FROM wm_items WHERE id = ANY($1::int[])', [depIds])).rows;
  const isDone = new Map(deps.map((d) => [d.id, itemState(board.columns, d).done]));
  const people = board.columns.filter((x) => x.type === 'person');
  for (const w of waiting) {
    if ((w.depends_on ?? []).some((d) => !isDone.get(d))) continue;
    const to = new Set(people.flatMap((p) => (w.values[p.id] as number[] | null) ?? []));
    to.delete(actorId);
    for (const u of to) await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)',
      [u, w.id, board.id, `"${done.name}" is done, so "${w.name}" can start`]);
  }
}

export async function loadBoard(boardId: number, c?: PoolClient): Promise<Board> {
  const sql = 'SELECT id, workspace_id, name, description, columns, position, overview FROM wm_boards WHERE id = $1';
  const b = c ? (await c.query<Board>(sql, [boardId])).rows[0] : await one<Board>(sql, [boardId]);
  if (!b) throw new HttpError(404, 'Project not found');
  b.overview = { ...EMPTY_OVERVIEW, ...(b.overview ?? {}) };
  return b;
}

export async function userNames(c?: PoolClient): Promise<Map<number, string>> {
  const sql = 'SELECT id, name FROM wm_users';
  const rows = c ? (await c.query<{ id: number; name: string }>(sql)).rows : await q<{ id: number; name: string }>(sql);
  return new Map(rows.map((r) => [r.id, r.name]));
}

const today = () => todayISO();

/**
 * Runs the board's automations for one event. Actions are applied once and
 * do not trigger further automations, so recipes can't loop.
 */
export async function runAutomations(
  c: PoolClient, board: Board, item: Item,
  event: { type: 'created' } | { type: 'changed'; columnId: string; before: CellValue; after: CellValue },
  actorId: number,
) {
  const { rows } = await c.query<Automation>('SELECT * FROM wm_automations WHERE board_id = $1 AND enabled ORDER BY id', [board.id]);
  const values = { ...item.values };
  let groupId = item.group_id;
  let changed = false;
  for (const a of rows) {
    const t = a.trigger;
    let fires = false;
    if (t.type === 'item_created') fires = event.type === 'created';
    else if (event.type === 'changed' && t.columnId === event.columnId) {
      if (t.type === 'status_change') fires = event.after !== event.before && (!t.labelId || t.labelId === event.after);
      if (t.type === 'person_assigned') {
        const before = new Set((event.before as number[] | null) ?? []);
        fires = ((event.after as number[] | null) ?? []).some((u) => !before.has(u));
      }
    }
    if (!fires) continue;
    const act = a.action;
    const col = board.columns.find((x) => x.id === act.columnId);
    let ran = true;
    if (act.type === 'set_status' && col && col.labels?.some((l) => l.id === act.labelId)) {
      values[col.id] = act.labelId!; changed = true;
    } else if (act.type === 'assign_person' && col?.type === 'person' && act.userId) {
      const cur = (values[col.id] as number[] | null) ?? [];
      if (!cur.includes(act.userId)) values[col.id] = [...cur, act.userId];
      changed = true;
    } else if (act.type === 'set_date_today' && col && (col.type === 'date')) {
      values[col.id] = today(); changed = true;
    } else if (act.type === 'move_to_group' && act.groupId && item.parent_id) {
      ran = false; // A subtask stays in its parent's phase.
    } else if (act.type === 'move_to_group' && act.groupId) {
      const g = await c.query('SELECT id FROM wm_groups WHERE id = $1 AND board_id = $2', [act.groupId, board.id]);
      if (g.rowCount) { groupId = act.groupId; changed = true; } else ran = false;
    } else if (act.type === 'notify') {
      let recipients: number[] = [];
      if (act.userId) recipients = [act.userId];
      else if (col?.type === 'person') recipients = (values[col.id] as number[] | null) ?? [];
      const msg = (act.message || 'An automation was triggered').slice(0, 200);
      for (const r of recipients) {
        await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)', [r, item.id, board.id, msg]);
      }
    } else ran = false;
    if (ran) await c.query('UPDATE wm_automations SET runs = runs + 1 WHERE id = $1', [a.id]);
  }
  if (changed) {
    await c.query('UPDATE wm_items SET values = $1, group_id = $2, updated_at = NOW() WHERE id = $3', [JSON.stringify(values), groupId, item.id]);
    if (groupId !== item.group_id) await c.query('UPDATE wm_items SET group_id = $1 WHERE parent_id = $2', [groupId, item.id]);
    await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)', [board.id, item.id, actorId, 'Automation updated this task']);
  }
}

export async function notifyNewAssignees(c: PoolClient, board: Board, item: Item, col: Column, before: CellValue, after: CellValue, actorId: number, actorName: string) {
  if (col.type !== 'person') return;
  const prev = new Set((before as number[] | null) ?? []);
  for (const u of (after as number[] | null) ?? []) {
    if (prev.has(u) || u === actorId) continue;
    await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)',
      [u, item.id, board.id, `${actorName} assigned you to "${item.name}"`]);
  }
}

function addDays(n: number) {
  return addDaysISO(todayISO(), n);
}

/** Creates a board with sensible default columns and two groups. */
/** Adds an empty project with the given columns and details, at the end of its department. */
export async function createBoardShell(c: PoolClient, workspaceId: number, name: string, columns: Column[], overview: Overview, description = '') {
  const pos = await c.query('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM wm_boards WHERE workspace_id = $1', [workspaceId]);
  const b = await c.query<{ id: number }>(
    'INSERT INTO wm_boards (workspace_id, name, description, columns, position, overview) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [workspaceId, name, description.slice(0, 2000), JSON.stringify(columns), pos.rows[0].p, JSON.stringify(cleanOverview(overview))]);
  return b.rows[0].id;
}

/** The company's department that a sidebar department stands for, or '' when its name isn't on the list. */
export async function listedDepartment(c: PoolClient, workspaceId: number): Promise<string> {
  const r = await c.query<{ name: string }>(`SELECT d.name FROM wm_settings s CROSS JOIN LATERAL jsonb_array_elements_text(s.value) d(name)
    JOIN wm_workspaces w ON lower(btrim(w.name)) = lower(btrim(d.name)) WHERE s.key = 'departments' AND w.id = $1 LIMIT 1`, [workspaceId]);
  return r.rows[0]?.name ?? '';
}

export async function createBoard(c: PoolClient, workspaceId: number, name: string, userId: number, sample = false, department = '') {
  const dept = (await listedDepartment(c, workspaceId)) || department;
  const status = defaultColumn('status');
  if (!sample) {
    // New boards use the company's own status options from Admin → Lists.
    const custom = (await c.query<{ value: Label[] }>("SELECT value FROM wm_settings WHERE key = 'statusLabels'")).rows[0]?.value;
    if (Array.isArray(custom) && custom.length) status.labels = custom.map((l) => ({ ...l }));
  }
  const person = defaultColumn('person', 'Owner');
  const date = defaultColumn('date', 'Due date');
  const estimate: Column = { ...defaultColumn('numbers', 'Est. hours'), unit: 'h', role: 'estimate' };
  const actual: Column = { ...defaultColumn('numbers', 'Actual hours'), unit: 'h', role: 'actual' };
  const columns: Column[] = [person, status, date, estimate, actual];
  let prio: Column | undefined, timeline: Column | undefined, budget: Column | undefined;
  if (sample) {
    prio = defaultColumn('priority'); timeline = defaultColumn('timeline');
    budget = { ...defaultColumn('numbers', 'Budget'), unit: '$' };
    columns.push(prio, timeline, budget, defaultColumn('text', 'Notes'));
  }
  const pos = await c.query('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM wm_boards WHERE workspace_id = $1', [workspaceId]);
  const b = await c.query<{ id: number }>(
    'INSERT INTO wm_boards (workspace_id, name, columns, position, overview) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    // Whoever creates a project owns it until they hand it on.
    [workspaceId, name, JSON.stringify(columns), pos.rows[0].p, JSON.stringify({ owner_id: userId, ...(dept ? { department: dept } : {}) })]);
  const boardId = b.rows[0].id;
  const groupTitles = sample ? ['This sprint', 'Next up', 'Completed'] : ['To do', 'Later'];
  const groups: number[] = [];
  for (const [i, title] of groupTitles.entries()) {
    const g = await c.query<{ id: number }>('INSERT INTO wm_groups (board_id, title, color, position) VALUES ($1, $2, $3, $4) RETURNING id',
      [boardId, title, [PALETTE[3], PALETTE[4], PALETTE[0]][i], i + 1]);
    groups.push(g.rows[0].id);
  }
  if (!sample) {
    for (const [i, n] of ['First item', 'Second item'].entries()) {
      await c.query('INSERT INTO wm_items (board_id, group_id, name, values, position, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
        [boardId, groups[0], n, JSON.stringify({ [status.id]: status.labels?.[0]?.id ?? null }), i + 1, userId]);
    }
    return boardId;
  }
  const rows: [number, string, string, string, number, number, number, number][] = [
    // group, name, status, priority, due offset, start offset, length, budget
    [0, 'Finalize launch messaging', 's_doing', 'p_high', 3, -4, 7, 1200],
    [0, 'Design landing page', 's_stuck', 'p_crit', 1, -6, 8, 3400],
    [0, 'Set up analytics events', 's_todo', 'p_med', 6, 1, 5, 800],
    [0, 'Write help center articles', 's_doing', 'p_low', 9, 0, 9, 600],
    [1, 'Plan webinar', 's_todo', 'p_med', 16, 8, 8, 1500],
    [1, 'Partner outreach list', 's_todo', 'p_low', 20, 12, 7, 0],
    [2, 'Competitive research', 's_done', 'p_med', -5, -14, 9, 900],
    [2, 'Pricing review', 's_done', 'p_high', -2, -10, 7, 0],
  ];
  for (const [i, r] of rows.entries()) {
    const values = {
      [person.id]: [userId], [status.id]: r[2], [prio!.id]: r[3], [date.id]: addDays(r[4]),
      [timeline!.id]: { start: addDays(r[5]), end: addDays(r[5] + r[6]) }, [budget!.id]: r[7] || null,
      [estimate.id]: r[6] * 2, [actual.id]: r[2] === 's_done' ? r[6] * 2 + 3 : null,
    };
    await c.query('INSERT INTO wm_items (board_id, group_id, name, values, position, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
      [boardId, groups[r[0]], r[1], JSON.stringify(values), i + 1, userId]);
  }
  await c.query('INSERT INTO wm_automations (board_id, trigger, action) VALUES ($1, $2, $3)', [boardId,
    JSON.stringify({ type: 'status_change', columnId: status.id, labelId: 's_done' }),
    JSON.stringify({ type: 'move_to_group', groupId: groups[2] })]);
  await c.query('INSERT INTO wm_automations (board_id, trigger, action) VALUES ($1, $2, $3)', [boardId,
    JSON.stringify({ type: 'status_change', columnId: status.id, labelId: 's_stuck' }),
    JSON.stringify({ type: 'notify', columnId: person.id, message: 'A task you own is stuck' })]);
  const overview: Overview = {
    ...EMPTY_OVERVIEW, goal: 'Grow new customers', department: 'Marketing', owner_id: userId, sponsor_id: userId,
    start: addDays(-14), go_live: addDays(21),
    measures: [{ id: newId('m'), name: 'Sign-ups in launch month', target: '500', baseline: '120', current: '180', frequency: 'weekly', owner_id: userId, updated_at: new Date().toISOString() }],
  };
  await c.query('UPDATE wm_boards SET overview = $1 WHERE id = $2', [JSON.stringify(overview), boardId]);
  return boardId;
}

/** Gives a brand-new installation one workspace with a sample board and dashboard. */
export async function seedIfEmpty(userId: number) {
  await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(727002)');
    const ws = await c.query('SELECT 1 FROM wm_workspaces LIMIT 1');
    if (ws.rowCount) return;
    const w = await c.query<{ id: number }>("INSERT INTO wm_workspaces (name, color, position) VALUES ('General', $1, 1) RETURNING id", [PALETTE[5]]);
    const boardId = await createBoard(c, w.rows[0].id, 'Product launch', userId, true);
    const board = (await c.query<Board>('SELECT columns FROM wm_boards WHERE id = $1', [boardId])).rows[0];
    const col = (t: ColumnType) => board.columns.find((x) => x.type === t)?.id;
    await c.query('INSERT INTO wm_dashboards (workspace_id, name, board_ids, widgets) VALUES ($1, $2, $3, $4)', [
      w.rows[0].id, 'Launch overview', [boardId], JSON.stringify([
        { id: newId('w'), type: 'battery', title: 'Overall progress', columnId: col('status') },
        { id: newId('w'), type: 'numbers', title: 'Total budget', columnId: col('numbers'), aggregate: 'sum' },
        { id: newId('w'), type: 'numbers', title: 'Tasks', aggregate: 'count' },
        { id: newId('w'), type: 'chart', title: 'Tasks by status', columnId: col('status'), chart: 'pie' },
        { id: newId('w'), type: 'chart', title: 'Items by priority', columnId: col('priority'), chart: 'bar' },
        { id: newId('w'), type: 'workload', title: 'Workload', columnId: col('person') },
        { id: newId('w'), type: 'list', title: 'Due this week', filter: 'due_week' },
      ])]);
  });
}
