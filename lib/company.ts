// Builds the company-wide picture: every project grouped by goal, with what needs attention.
import { EMPTY_OVERVIEW, type Board, type GoalDetail, type Item, type Measure } from './types';
import { daysBetween, projectHealth, rolledState, subtasksByParent, todayISO, type Health, type ProjectHealth } from './health';

export interface CompanyProject {
  id: number; name: string; workspace: string; workspace_id: number; goal: string; department: string; locations: string[];
  owner: string | null; sponsor: string | null; go_live: string;
  /** The owner, and everyone who owns a phase or a task in it: used by the My org filter. */
  owner_id: number | null; people: number[];
  health: ProjectHealth; measure: (Measure & { stale: boolean }) | null; measureCount: number;
}
/** A project on My projects: one the person owns or has tasks in, with their own open and overdue counts. */
export interface MyProject extends CompanyProject { owned: boolean; mine: { open: number; overdue: number } }
export interface Attention { board_id: number; kind: 'behind' | 'stuck' | 'stale' | 'no_measure' | 'handoff'; title: string; detail: string; href: string }
export interface DepartmentRow { name: string; projects: number; open: number; overdue: number; stuck: number; behind: number }
export interface CompanyData {
  totals: { active: number; on_track: number; at_risk: number; behind: number; overdue: number; stuck: number; goals: number; handoffs: number };
  goals: { name: string; projects: CompanyProject[]; detail?: GoalDetail }[];
  /** Owner and measure of every company goal, including goals with no projects yet. */
  goalDetails?: Record<string, GoalDetail>;
  attention: Attention[]; departments: DepartmentRow[];
  /** The project of each open handoff, so filtered views can count their own. */
  handoffBoards: number[];
}

const FREQ_DAYS = { weekly: 8, monthly: 32, quarterly: 95 } as const;
export const NO_GOAL = 'No company goal set';

/** Keeps only the projects `keep` allows, and recounts everything on the page from them. */
export function narrowCompany(data: CompanyData, keep: (p: CompanyProject) => boolean): CompanyData {
  const goals = data.goals.map((g) => ({ ...g, projects: g.projects.filter(keep) })).filter((g) => g.projects.length);
  const all = goals.flatMap((g) => g.projects);
  const ids = new Set(all.map((p) => p.id));
  return { ...data, goals, totals: totalsOf(all, goals.filter((g) => g.name !== NO_GOAL).length),
    departments: departmentRows(all), attention: data.attention.filter((a) => ids.has(a.board_id)), handoffBoards: data.handoffBoards.filter((b) => ids.has(b)) };
}

export function phaseOwnerMap(rows: { board_id: number; owner_id: number }[]) {
  const m = new Map<number, number[]>();
  for (const r of rows) m.set(r.board_id, [...(m.get(r.board_id) ?? []), r.owner_id]);
  return m;
}

export function measureStale(m: Measure, today = todayISO()) {
  if (m.source) return false; // The app keeps it up to date.
  if (!m.updated_at) return true;
  return daysBetween(m.updated_at.slice(0, 10), today) > FREQ_DAYS[m.frequency];
}

export function companyView(boards: (Board & { workspace_name: string })[], items: Item[], names: Map<number, string>, goalOrder: string[],
  extra?: { phaseOwners?: Map<number, number[]>; goalDetails?: Record<string, GoalDetail> }): CompanyData {
  const today = todayISO();
  const byBoard = new Map<number, Item[]>();
  for (const i of items) byBoard.set(i.board_id, [...(byBoard.get(i.board_id) ?? []), i]);
  const attention: Attention[] = [];

  const projects: CompanyProject[] = boards.map((b) => {
    const ov = { ...EMPTY_OVERVIEW, ...(b.overview ?? {}) };
    const list = byBoard.get(b.id) ?? [];
    const health = projectHealth({ columns: b.columns, overview: ov }, list, today);
    const measures = ov.measures.map((m) => ({ ...m, stale: measureStale(m, today) }));
    const href = `/boards/${b.id}?view=overview`;
    if (health.status === 'behind') attention.push({ board_id: b.id, kind: 'behind', title: b.name, detail: health.reasons.join(' · '), href });
    const kids = subtasksByParent(list);
    for (const i of list) {
      if (i.parent_id) continue;
      // A task is stuck when it or one of its open subtasks is; it is listed once.
      const s = rolledState(b.columns, i, kids.get(i.id), today);
      if (s.blocked) attention.push({ board_id: b.id, kind: 'stuck', title: i.name, detail: `Stuck in ${b.name}`, href: `/boards/${b.id}?item=${i.id}` });
    }
    if (health.status !== 'done') {
      for (const m of measures) if (m.stale) attention.push({ board_id: b.id, kind: 'stale', title: m.name, detail: `${b.name} · ${m.updated_at ? 'no update this ' + m.frequency.replace('ly', '') : 'never updated'}${m.owner_id ? ` · ${names.get(m.owner_id) ?? ''}` : ''}`, href });
      if (!measures.length && list.length) attention.push({ board_id: b.id, kind: 'no_measure', title: b.name, detail: 'No success measure yet', href });
    }
    return {
      id: b.id, name: b.name, workspace: b.workspace_name, workspace_id: b.workspace_id, goal: ov.goal.trim() || NO_GOAL, department: ov.department.trim(), locations: ov.locations,
      owner: ov.owner_id ? names.get(ov.owner_id) ?? null : null, sponsor: ov.sponsor_id ? names.get(ov.sponsor_id) ?? null : null,
      go_live: ov.go_live, health, measure: measures[0] ?? null, measureCount: measures.length,
      owner_id: ov.owner_id,
      people: [...new Set([...(ov.owner_id ? [ov.owner_id] : []), ...(extra?.phaseOwners?.get(b.id) ?? []),
        ...list.flatMap((i) => b.columns.filter((c) => c.type === 'person').flatMap((c) => (i.values[c.id] as number[] | null) ?? []))])],
    };
  });

  const order: Record<Attention['kind'], number> = { behind: 0, handoff: 1, stuck: 2, stale: 3, no_measure: 4 };
  attention.sort((a, b) => order[a.kind] - order[b.kind]);

  const goalNames = [...new Set([...goalOrder, ...projects.map((p) => p.goal)])]
    .filter((g) => g !== NO_GOAL && projects.some((p) => p.goal === g));
  if (projects.some((p) => p.goal === NO_GOAL)) goalNames.push(NO_GOAL);
  const rank: Record<Health, number> = { behind: 0, at_risk: 1, on_track: 2, not_started: 3, done: 4 };
  const goals = goalNames.map((name) => ({
    name, projects: projects.filter((p) => p.goal === name).sort((a, b) => rank[a.health.status] - rank[b.health.status]),
    ...(extra?.goalDetails?.[name] ? { detail: extra.goalDetails[name] } : {}),
  }));

  return { totals: totalsOf(projects, goals.filter((g) => g.name !== NO_GOAL).length), goals, attention, departments: departmentRows(projects), handoffBoards: [] };
}

/** The headline counts for a set of projects. Handoffs are counted by the caller. */
export function totalsOf(projects: CompanyProject[], goals: number): CompanyData['totals'] {
  return {
    active: projects.filter((p) => p.health.status !== 'done').length,
    on_track: projects.filter((p) => p.health.status === 'on_track').length,
    at_risk: projects.filter((p) => p.health.status === 'at_risk').length,
    behind: projects.filter((p) => p.health.status === 'behind').length,
    overdue: projects.reduce((s, p) => s + p.health.overdue, 0),
    stuck: projects.reduce((s, p) => s + p.health.blocked, 0),
    goals, handoffs: 0,
  };
}

export function departmentRows(projects: CompanyProject[]): DepartmentRow[] {
  const depts = new Map<string, DepartmentRow>();
  for (const p of projects) {
    const name = p.department || 'No department';
    const d = depts.get(name) ?? { name, projects: 0, open: 0, overdue: 0, stuck: 0, behind: 0 };
    d.projects++; d.open += p.health.total - p.health.done; d.overdue += p.health.overdue; d.stuck += p.health.blocked;
    if (p.health.status === 'behind') d.behind++;
    depts.set(name, d);
  }
  return [...depts.values()].sort((a, b) => b.open - a.open);
}
