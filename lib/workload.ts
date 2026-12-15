// Who has room: planned project hours per person over the next four weeks, from task estimates.
import { EMPTY_OVERVIEW, type Board, type Item } from './types';
import { countedHours, dueDate, hoursColumns, itemState, projectHealth, todayISO, type Health } from './health';

export const WEEKS = 4;

export interface WorkTask { id: number; name: string; board_id: number; board_name: string; hours: number; due: string | null; overdue?: boolean }
export interface PersonLoad {
  id: number; name: string; department: string; hours_per_week: number;
  open: number; overdue: number; planned: number[]; tasks: WorkTask[][]; confirmations: number;
  /** Every open task of theirs, for the Open and Overdue counts to open. */
  openTasks: WorkTask[];
}
export interface TeamProject {
  id: number; name: string; department: string; goal: string; locations: string[]; status: Health; open: number; owner_id: number | null;
  /** People who own a phase in it, for the My org tab. */
  phase_owners?: number[];
  estimate: number; actual: number; doneEstimate: number; doneActual: number;
}
export interface WorkloadData { weeks: string[]; people: PersonLoad[]; projects: TeamProject[] }

/** Monday of the week that contains the given day. */
export function weekStart(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const plusDays = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function loadLevel(planned: number, available: number): 'room' | 'full' | 'over' {
  if (available <= 0) return planned > 0 ? 'over' : 'room';
  const r = planned / available;
  return r > 1 ? 'over' : r >= 0.8 ? 'full' : 'room';
}

export function workload(
  boards: Board[], items: Item[],
  users: { id: number; name: string; department: string; hours_per_week: number }[],
  confirmations: Map<number, number>, today = todayISO(),
): WorkloadData {
  const first = weekStart(today);
  const weeks = Array.from({ length: WEEKS }, (_, i) => plusDays(first, i * 7));
  const end = plusDays(first, WEEKS * 7);
  const people = new Map<number, PersonLoad>(users.map((u) => [u.id, {
    id: u.id, name: u.name, department: u.department, hours_per_week: Number(u.hours_per_week) || 0,
    open: 0, overdue: 0, planned: Array(WEEKS).fill(0), tasks: Array.from({ length: WEEKS }, () => []), openTasks: [],
    confirmations: confirmations.get(u.id) ?? 0,
  }]));
  const byBoard = new Map<number, Item[]>();
  for (const i of items) byBoard.set(i.board_id, [...(byBoard.get(i.board_id) ?? []), i]);
  const projects: TeamProject[] = [];

  for (const b of boards) {
    const list = byBoard.get(b.id) ?? [];
    const personCols = b.columns.filter((c) => c.type === 'person');
    const hrs = hoursColumns(b.columns);
    // A task whose subtasks carry their own hours counts only the subtasks', so nothing is planned twice.
    const est = countedHours(list, hrs.estimate), act = countedHours(list, hrs.actual);
    let doneEstimate = 0, doneActual = 0;
    for (const i of list) {
      const st = itemState(b.columns, i);
      if (st.done) {
        // Only tasks with both numbers recorded give a fair estimate-vs-actual comparison.
        const e = est.get(i.id), a = act.get(i.id);
        if (e !== undefined && a !== undefined) { doneEstimate += e; doneActual += a; }
        continue;
      }
      const who = [...new Set(personCols.flatMap((c) => (i.values[c.id] as number[] | null) ?? []))];
      if (!who.length) continue;
      const due = dueDate(b.columns, i);
      const share = (est.get(i.id) ?? 0) / who.length;
      // Late work is still owed, so it lands in this week.
      const wk = !due ? -1 : due < first ? 0 : due >= end ? -1 : Math.floor((Date.parse(due) - Date.parse(first)) / (7 * 86400000));
      for (const uid of who) {
        const p = people.get(uid);
        if (!p) continue;
        p.open++;
        if (due && due < today) p.overdue++;
        p.openTasks.push({ id: i.id, name: i.name, board_id: b.id, board_name: b.name, hours: share, due, overdue: !!(due && due < today) });
        if (wk >= 0) {
          p.planned[wk] += share;
          p.tasks[wk].push({ id: i.id, name: i.name, board_id: b.id, board_name: b.name, hours: share, due });
        }
      }
    }
    const ov = { ...EMPTY_OVERVIEW, ...(b.overview ?? {}) };
    const h = projectHealth({ columns: b.columns, overview: ov }, list, today);
    projects.push({ id: b.id, name: b.name, department: ov.department, goal: ov.goal, owner_id: ov.owner_id, locations: ov.locations, status: h.status, open: h.total - h.done, estimate: h.estimate, actual: h.actual, doneEstimate, doneActual });
  }
  for (const p of people.values()) p.planned = p.planned.map((n) => Math.round(n * 10) / 10);
  return { weeks, people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)), projects };
}
