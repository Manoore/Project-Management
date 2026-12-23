// Creates a whole project from the one-tab project sheet (Excel). The browser reads the sheet into rows;
// this file finds the four sections, matches names to people and clinics, and builds the project.
import type { PoolClient } from 'pg';
import { createBoardShell, defaultColumn, newId, syncDoneAt } from './board-logic';
import { routeAllows } from './handoff-access';
import { scopedLocations } from './scope';
import { parseRepeat } from './repeat';
import type { Column, HandoffPlan, Label, Measure, MeasureFrequency, MeasureSource, Overview, ProjectScope, Settings } from './types';
import { EMPTY_OVERVIEW, PALETTE } from './types';

export type Cell = string | number | boolean | null;

export interface SheetTask {
  row: number; phase: string; name: string; parent: string; owner: string; due: string; status: string; priority: string;
  est: number | null; actual: number | null; checker: string; confirm: string; waits: string; notes: string; repeat: string; each: string; markedBy: string; marks: Record<string, string>;
}
export interface SheetMeasure { name: string; target: string; baseline: string; current: string; frequency: string; who: string; source: string }
export interface SheetProject {
  name: string; department: string; goal: string; owner: string; sponsor: string; start: string; go_live: string;
  reaches: string; regions: string[]; clinics: string[]; compliance_goal: number | null; description: string;
  measures: SheetMeasure[]; questions: string[]; tasks: SheetTask[];
}

const MAX_TASKS = 1000;
const clean = (v: unknown) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim());
const key = (v: unknown) => clean(v).toLowerCase();
const list = (v: unknown) => clean(v).split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
/** "Each clinic" in the sheet: Yes (or Y, X, True, ✓) makes the task a clinic task. */
const eachClinic = (v: string) => /^(y|yes|x|true|✓|✔)$/i.test(v.trim());

const num = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};
/** Dates come as ISO strings from the browser (Excel dates), or as text typed by hand. */
export function toDay(v: unknown): string {
  const s = clean(v);
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

type Section = 'project' | 'measures' | 'questions' | 'tasks' | null;
function sectionOf(first: string): Section {
  if (!/^\d+\s*[.)]/.test(first)) return null;
  const t = first.toLowerCase();
  if (/success measures|goals/.test(t)) return 'measures';
  if (/scorecard|questions/.test(t)) return 'questions';
  if (/tasks|steps/.test(t)) return 'tasks';
  if (/project/.test(t)) return 'project';
  return null;
}

const PROJECT_FIELDS: [RegExp, keyof SheetProject][] = [
  [/^project( name)?$/, 'name'], [/^department/, 'department'], [/^company goal|^company priority/, 'goal'], [/^owner/, 'owner'],
  [/^sponsor/, 'sponsor'], [/^start/, 'start'], [/^go-?live/, 'go_live'], [/^reaches|^who it reaches/, 'reaches'],
  [/^regions/, 'regions'], [/^clinics/, 'clinics'], [/^compliance goal/, 'compliance_goal'], [/^description|^why/, 'description'],
];
const TASK_COLS: Record<string, keyof SheetTask> = {
  phase: 'phase', stage: 'phase', task: 'name', step: 'name', 'subtask of': 'parent', owner: 'owner', 'who owns it': 'owner',
  'due date': 'due', status: 'status', priority: 'priority', 'est. hours': 'est', 'hours planned': 'est', 'actual hours': 'actual',
  'hours it took': 'actual', 'who checks it': 'checker', 'what they confirm': 'confirm', 'how we know it is done': 'confirm', 'waits on': 'waits',
  notes: 'notes', note: 'notes', comments: 'notes', repeats: 'repeat', repeat: 'repeat',
  'each clinic': 'each', 'track at each clinic': 'each', 'marked by': 'markedBy', 'who marks it done': 'markedBy',
};
const MEASURE_COLS: Record<string, keyof SheetMeasure> = {
  'what you will measure': 'name', 'what we measure': 'name', goal: 'target', target: 'target', 'where it started': 'baseline', today: 'baseline',
  'where it is now': 'current', latest: 'current', 'how often': 'frequency', 'who updates it': 'who', 'where the number comes from': 'source',
};

/** Reads the one-tab project sheet. Unknown columns in the task table are taken as clinic names. */
export function parseSheet(rows: Cell[][]): { project: SheetProject; errors: string[] } {
  const p: SheetProject = { name: '', department: '', goal: '', owner: '', sponsor: '', start: '', go_live: '', reaches: '', regions: [], clinics: [],
    compliance_goal: null, description: '', measures: [], questions: [], tasks: [] };
  const errors: string[] = [];
  let section: Section = null;
  let header: string[] | null = null;
  let phase = '', lastTop = '';
  rows.forEach((raw, i) => {
    const r = (raw ?? []).map((c) => (c === undefined ? null : c));
    const first = clean(r[0]);
    const s = sectionOf(first);
    if (s) { section = s; header = null; return; }
    if (!r.some((c) => clean(c))) return;
    if (section === 'project') {
      const label = key(r[0]).replace(/\s*\(.*\)$/, '');
      const f = PROJECT_FIELDS.find(([re]) => re.test(label));
      if (!f) return;
      const v = r.slice(1).find((c) => clean(c)) ?? '';
      const k = f[1];
      if (k === 'regions' || k === 'clinics') p[k] = list(v);
      else if (k === 'compliance_goal') p.compliance_goal = num(v);
      else if (k === 'start' || k === 'go_live') p[k] = toDay(v);
      else (p as unknown as Record<string, string>)[k] = clean(v).slice(0, k === 'description' ? 2000 : 120);
      return;
    }
    if (!header) {
      const h = r.map(key);
      const want = section === 'measures' ? MEASURE_COLS : section === 'tasks' ? TASK_COLS : { question: 'q' };
      if (h.some((x) => x in want)) header = r.map(clean);
      return;
    }
    const cols = header;
    const get = (name: string) => { const j = cols.findIndex((c) => c.toLowerCase() === name); return j < 0 ? null : r[j]; };
    if (section === 'questions') {
      const q = clean(get('question') ?? r[0]);
      if (q) p.questions.push(q.slice(0, 160));
      return;
    }
    if (section === 'measures') {
      const m: SheetMeasure = { name: '', target: '', baseline: '', current: '', frequency: '', who: '', source: '' };
      cols.forEach((c, j) => { const f = MEASURE_COLS[c.toLowerCase()]; if (f && !m[f]) m[f] = clean(r[j]); });
      if (m.name) p.measures.push(m);
      return;
    }
    if (section === 'tasks') {
      const t: SheetTask = { row: i + 1, phase: '', name: '', parent: '', owner: '', due: '', status: '', priority: '', est: null, actual: null,
        checker: '', confirm: '', waits: '', notes: '', repeat: '', each: '', markedBy: '', marks: {} };
      cols.forEach((c, j) => {
        if (!c) return;
        const f = TASK_COLS[c.toLowerCase()];
        if (!f) { const v = clean(r[j]); if (v) t.marks[c] = v; return; }
        if (f === 'est' || f === 'actual') t[f] = num(r[j]);
        else if (f === 'due') t.due = toDay(r[j]);
        else if (f !== 'marks' && f !== 'row' && !(t as unknown as Record<string, unknown>)[f]) (t as unknown as Record<string, string>)[f] = clean(r[j]);
      });
      // A sub-step can be shown with an arrow under its main step instead of naming it in "Subtask of".
      const arrow = /^(↳|->|→|-)\s*/.test(t.name);
      t.name = t.name.replace(/^(↳|->|→)\s*/, '').slice(0, 255);
      if (!t.name) return;
      if (t.phase) phase = t.phase; else t.phase = phase;
      if (!t.parent && arrow) t.parent = lastTop;
      if (!t.parent) lastTop = t.name;
      if (!t.phase) { errors.push(`Row ${i + 1}: "${t.name}" has no phase`); return; }
      p.tasks.push(t);
    }
  });
  if (!p.name) errors.push('The sheet has no project name. Fill in "Project name" in section 1.');
  if (!p.tasks.length) errors.push('The sheet has no tasks. Section 4 needs at least one task.');
  if (p.tasks.length > MAX_TASKS) errors.push(`Up to ${MAX_TASKS} tasks in one project`);
  if (p.measures.length > 12) errors.push('Up to 12 success measures');
  return { project: p, errors };
}

export interface Person { id: number; name: string; department: string }

/** Matches a typed name to a person: the full name, or a first name that only one person has. */
export function matchPerson(people: Person[], name: string): Person | null {
  const n = key(name);
  if (!n) return null;
  const full = people.filter((u) => key(u.name) === n);
  if (full.length === 1) return full[0];
  const first = people.filter((u) => key(u.name).split(' ')[0] === n);
  return first.length === 1 ? first[0] : null;
}

const SOURCES: [RegExp, MeasureSource][] = [
  [/clinics at/, 'clinics_at_goal'], [/average/, 'compliance_avg'], [/on time|due date/, 'tasks_on_time'], [/tasks done/, 'tasks_done'],
];

export interface ImportPlan {
  project: SheetProject; overview: Overview; warnings: string[]; errors: string[];
  people: Map<string, Person | null>; workspaceId: number | null;
  summary: { name: string; phases: number; tasks: number; subtasks: number; measures: number; questions: number; clinics: number; checks: number; marks: number; clinicTasks: number; byLead: number };
}

/** Works out everything the import will create, and what it will leave out, without writing anything. */
export function planImport(rows: Cell[][], people: Person[], settings: Settings, workspaces: { id: number; name: string }[]): ImportPlan {
  const { project: p, errors } = parseSheet(rows);
  const warnings: string[] = [];
  const found = new Map<string, Person | null>();
  const who = (name: string) => {
    if (!name) return null;
    if (!found.has(name)) found.set(name, matchPerson(people, name));
    return found.get(name) ?? null;
  };
  // Scope
  const reach = key(p.reaches);
  const scope: ProjectScope = /company|everyone|all/.test(reach) ? 'company' : /region/.test(reach) ? 'region' : /clinic/.test(reach) || p.clinics.length ? 'clinic' : '';
  const known = new Map(settings.locations.map((l) => [key(l.name), l.name]));
  const clinicName = (c: string) => known.get(key(c)) ?? known.get(key(c).replace(/ clinic$/, '')) ?? null;
  const picked = p.clinics.map((c) => clinicName(c));
  const missingClinics = p.clinics.filter((_, i) => !picked[i]);
  const overview: Overview = {
    ...EMPTY_OVERVIEW,
    goal: p.goal, department: p.department,
    owner_id: who(p.owner)?.id ?? null, sponsor_id: who(p.sponsor)?.id ?? null, start: p.start, go_live: p.go_live,
    scope, regions: scope === 'region' ? p.regions : [], locations: [],
    score_items: [...new Set(p.questions)].slice(0, 20),
    compliance_goal: p.compliance_goal && p.compliance_goal >= 1 && p.compliance_goal <= 100 ? Math.round(p.compliance_goal) : 90,
    measures: p.measures.slice(0, 12).map((m): Measure => ({
      id: newId('m'), name: m.name.slice(0, 80), target: m.target.slice(0, 40), baseline: m.baseline.slice(0, 40), current: m.current.slice(0, 40),
      frequency: (/week/i.test(m.frequency) ? 'weekly' : /quarter/i.test(m.frequency) ? 'quarterly' : 'monthly') as MeasureFrequency,
      owner_id: who(m.who)?.id ?? null, updated_at: m.current ? new Date().toISOString() : null,
      source: SOURCES.find(([re]) => re.test(m.source.toLowerCase()))?.[1] ?? '',
    })),
  };
  overview.locations = scopedLocations({ scope, regions: overview.regions, locations: picked.filter((x): x is string => !!x) }, settings.locations);
  if (missingClinics.length) warnings.push(`${missingClinics.length} ${missingClinics.length === 1 ? 'clinic is' : 'clinics are'} not in Admin → Clinics and will be left out: ${missingClinics.slice(0, 8).join(', ')}${missingClinics.length > 8 ? '…' : ''}`);
  if (scope === 'region') {
    const regions = new Set(settings.locations.map((l) => l.region || 'Other'));
    const bad = p.regions.filter((r) => !regions.has(r));
    if (bad.length) warnings.push(`Regions not in Admin: ${bad.join(', ')}`);
  }
  // Tasks
  const names = new Set<string>();
  const tops = new Set(p.tasks.filter((t) => !t.parent).map((t) => key(t.name)));
  for (const t of p.tasks) {
    if (t.parent && !tops.has(key(t.parent))) { warnings.push(`Row ${t.row}: main task "${t.parent}" not found, so "${t.name}" is added as a task`); t.parent = ''; }
    names.add(key(t.name));
    who(t.owner); who(t.checker);
    if (t.repeat && parseRepeat(t.repeat) === undefined) warnings.push(`Row ${t.row}: "${t.repeat}" is not a repeat we know (Daily, Weekly, Monthly or Quarterly), so "${t.name}" will not repeat`);
  }
  for (const t of p.tasks) {
    for (const w of list(t.waits)) if (!names.has(key(w))) warnings.push(`Row ${t.row}: "${t.name}" waits on "${w}", which is not a task in the sheet`);
  }
  const markCols = new Set(p.tasks.flatMap((t) => Object.keys(t.marks)));
  const badCols = [...markCols].filter((c) => !overview.locations.includes(clinicName(c) ?? ''));
  if (badCols.length) warnings.push(`Clinic columns not in this project's clinics will be ignored: ${badCols.slice(0, 8).join(', ')}${badCols.length > 8 ? '…' : ''}`);
  let marks = 0;
  for (const t of p.tasks) for (const [c, v] of Object.entries(t.marks)) if (!badCols.includes(c) && /^(done|confirmed)$/i.test(v)) marks++;
  const unknown = [...found.entries()].filter(([, v]) => !v).map(([k]) => k);
  if (unknown.length) warnings.push(`Not people in PlanAscend yet, so left blank: ${unknown.join(', ')}. Invite them, or change the name to match, then import again.`);
  const checks = p.tasks.filter((t) => t.checker && found.get(t.checker)).length;
  const noCheck = p.tasks.filter((t) => t.checker && !found.get(t.checker)).length;
  if (noCheck) warnings.push(`${noCheck} ${noCheck === 1 ? 'task loses its' : 'tasks lose their'} "Who checks it" because the checker is not in PlanAscend`);
  const ws = workspaces.find((w) => key(w.name) === key(p.department));
  const phases = new Set(p.tasks.map((t) => t.phase)).size;
  return {
    project: p, overview, warnings, errors, people: found, workspaceId: ws?.id ?? null,
    summary: { name: p.name, phases, tasks: p.tasks.filter((t) => !t.parent).length, subtasks: p.tasks.filter((t) => t.parent).length,
      measures: overview.measures.length, questions: overview.score_items.length, clinics: overview.locations.length, checks, marks,
      clinicTasks: p.tasks.filter((t) => eachClinic(t.each)).length, byLead: p.tasks.filter((t) => eachClinic(t.each) && /lead/i.test(t.markedBy)).length },
  };
}

/** Writes the project. Runs inside the caller's transaction. */
export async function createFromPlan(c: PoolClient, plan: ImportPlan, workspaceId: number, user: { id: number; name: string }, settings: Settings) {
  const p = plan.project;
  const status = defaultColumn('status');
  if (settings.statusLabels?.length) status.labels = settings.statusLabels.map((l) => ({ ...l }));
  const person = defaultColumn('person', 'Owner');
  const date = defaultColumn('date', 'Due date');
  const est: Column = { ...defaultColumn('numbers', 'Est. hours'), unit: 'h', role: 'estimate' };
  const act: Column = { ...defaultColumn('numbers', 'Actual hours'), unit: 'h', role: 'actual' };
  const columns: Column[] = [person, status, date];
  let prio: Column | undefined;
  if (p.tasks.some((t) => t.priority)) {
    prio = defaultColumn('priority');
    if (settings.priorityLabels?.length) prio.labels = settings.priorityLabels.map((l) => ({ ...l }));
    columns.push(prio);
  }
  columns.push(est, act);
  // Notes get their own column only when the sheet has some.
  const notes = p.tasks.some((t) => t.notes) ? { ...defaultColumn('text', 'Notes'), width: 260 } : undefined;
  if (notes) columns.push(notes);
  const boardId = await createBoardShell(c, workspaceId, p.name.slice(0, 80), columns, plan.overview, p.description);

  const label = (labels: Label[] | undefined, v: string, fallback: string | null) => {
    const k = key(v);
    if (!k) return fallback;
    const hit = labels?.find((l) => key(l.label) === k)
      ?? (/block|stuck|stopped/.test(k) ? labels?.find((l) => /stuck|block/i.test(l.label)) : undefined)
      ?? (/progress|doing|started/.test(k) && k !== 'not started' ? labels?.find((l) => /progress|doing|working/i.test(l.label)) : undefined)
      ?? (/done|complete|finished/.test(k) ? labels?.find((l) => l.done) : undefined);
    return hit?.id ?? fallback;
  };
  const groups = new Map<string, number>();
  for (const t of p.tasks) {
    if (groups.has(t.phase)) continue;
    const g = await c.query<{ id: number }>('INSERT INTO wm_groups (board_id, title, color, position) VALUES ($1, $2, $3, $4) RETURNING id',
      [boardId, t.phase.slice(0, 80), PALETTE[groups.size % PALETTE.length], groups.size + 1]);
    groups.set(t.phase, g.rows[0].id);
  }
  const ids = new Map<string, number>();
  const all: number[] = [];
  const rowIds: number[] = [];
  const topIds = new Map<string, number>();
  const handoffFrom = plan.overview.department || '';
  let pos = 0;
  for (const t of p.tasks) {
    const owner = t.owner ? plan.people.get(t.owner) : null;
    const values: Record<string, unknown> = {
      [person.id]: owner ? [owner.id] : null,
      [status.id]: label(status.labels, t.status, status.labels?.[0]?.id ?? null),
      [date.id]: t.due || null, [est.id]: t.est, [act.id]: t.actual,
    };
    if (prio) values[prio.id] = label(prio.labels, t.priority, null);
    if (notes && t.notes) values[notes.id] = t.notes.slice(0, 2000);
    const checker = t.checker ? plan.people.get(t.checker) : null;
    let handoff: HandoffPlan | null = null;
    if (checker) {
      const team = checker.department || '';
      if (routeAllows(settings.handoffAccess, handoffFrom, team)) {
        handoff = { to_user: checker.id, to_team: team, ask: (t.confirm || `Confirm "${t.name}" is done`).slice(0, 300), due_days: settings.rules.confirmDays ?? 3 };
      }
    }
    const groupId = groups.get(t.phase)!;
    const r = await c.query<{ id: number }>(
      `INSERT INTO wm_items (board_id, group_id, name, values, position, created_by, parent_id, handoff, repeat, per_clinic, clinic_marker)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [boardId, groupId, t.name, JSON.stringify(values), ++pos, user.id, null, handoff ? JSON.stringify(handoff) : null, parseRepeat(t.repeat) ?? null,
        eachClinic(t.each), eachClinic(t.each) && /lead/i.test(t.markedBy) ? 'lead' : null]);
    const itemId = r.rows[0].id;
    all.push(itemId); rowIds.push(itemId);
    if (!ids.has(key(t.name))) ids.set(key(t.name), itemId);
    if (!t.parent) topIds.set(key(t.name), itemId);
    for (const [col, v] of Object.entries(t.marks)) {
      const loc = plan.overview.locations.find((l) => key(l) === key(col) || key(l) === key(col).replace(/ clinic$/, ''));
      const state = /^confirmed$/i.test(v) ? 'confirmed' : /^done$/i.test(v) ? 'done' : null;
      if (loc && state) await c.query('INSERT INTO wm_rollout (item_id, location, state, updated_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [itemId, loc, state, user.id]);
    }
  }
  // Second pass, once every row exists: a main task can sit below its subtasks in the sheet,
  // and two rows can share a name, so links go by row and only the targets are found by name.
  for (const [i, t] of p.tasks.entries()) {
    const me = rowIds[i];
    const parentId = t.parent ? topIds.get(key(t.parent)) : undefined;
    if (parentId && parentId !== me) {
      await c.query('UPDATE wm_items SET parent_id = $1, group_id = (SELECT group_id FROM wm_items WHERE id = $1) WHERE id = $2', [parentId, me]);
    }
    const deps = list(t.waits).map((w) => ids.get(key(w))).filter((x): x is number => !!x && x !== me).slice(0, 20);
    if (deps.length) await c.query('UPDATE wm_items SET depends_on = $1 WHERE id = $2', [[...new Set(deps)], me]);
  }
  await syncDoneAt(c, { id: boardId, columns }, all);
  await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, NULL, $2, $3)', [boardId, user.id, `${user.name} imported this project from Excel`]);
  return boardId;
}
