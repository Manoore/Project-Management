// Project status worked out from the tasks themselves, so nobody has to set it in a meeting.
import type { Board, CellValue, Column, Item, Label, Timeline } from './types';

export type Health = 'not_started' | 'on_track' | 'at_risk' | 'behind' | 'done';
export const HEALTH: Record<Health, { label: string; color: string }> = {
  not_started: { label: 'Not started', color: '#9aa5b1' },
  on_track: { label: 'On track', color: '#1f9d6b' },
  at_risk: { label: 'At risk', color: '#f2a93b' },
  behind: { label: 'Behind', color: '#e0505b' },
  done: { label: 'Complete', color: '#3b7ddd' },
};

export interface ProjectHealth {
  status: Health; reasons: string[];
  total: number; done: number; progress: number; overdue: number; blocked: number;
  estimate: number; actual: number; nextDate: string | null; nextLabel: string;
}

// Days follow the company's time zone (Admin → General), so a task turns overdue at local midnight, not UTC midnight.
let companyTz = '';
export function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false;
  try { new Intl.DateTimeFormat('en-CA', { timeZone: tz }); return true; } catch { return false; }
}
/** Set once per request on the server (from the signed-in user's lookup) and on load in the browser. Empty means UTC. */
export function setCompanyTimeZone(tz: unknown) { companyTz = validTimeZone(tz) ? tz : ''; }
export function companyTimeZone() { return companyTz; }
/** The calendar day a moment falls on in the company's time zone, as YYYY-MM-DD. */
export function dayOf(at: Date = new Date()) {
  if (!companyTz) return at.toISOString().slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: companyTz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}
export const todayISO = () => dayOf();
/** A YYYY-MM-DD day moved by n days. */
export function addDaysISO(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}

/** A label set to mean stuck, or, when nobody has said, one called Stuck or Blocked. */
export function isBlockedLabel(l: Label | undefined) {
  if (!l) return false;
  if (typeof l.blocked === 'boolean') return l.blocked;
  return l.id === 's_stuck' || /stuck|blocked/i.test(l.label);
}

/** The date column that holds due dates: the one marked as the due date, else the first date column. */
export function dueColumn(columns: Column[]) {
  return columns.find((c) => c.type === 'date' && c.role === 'due') ?? columns.find((c) => c.type === 'date');
}

/** The hours columns of a board: marked ones first, then ones titled like them. */
export function hoursColumns(columns: Column[]) {
  const nums = columns.filter((c) => c.type === 'numbers');
  return {
    estimate: nums.find((c) => c.role === 'estimate') ?? nums.find((c) => /est/i.test(c.title)),
    actual: nums.find((c) => c.role === 'actual') ?? nums.find((c) => /actual|spent/i.test(c.title)),
  };
}

export function dueDate(columns: Column[], item: Item): string | null {
  const c = dueSource(columns, item);
  const v = c && item.values[c.id];
  return (c?.type === 'timeline' ? (v as Timeline | null)?.end : (v as string | null)) || null;
}

/** The column a task's due date is read from, and so where a new one goes: the due column, else the first date or timeline filled in. */
export function dueSource(columns: Column[], item: Item): Column | undefined {
  const due = dueColumn(columns);
  if (due?.role === 'due') return due;
  const filled = columns.find((c) => c.type === 'date' && typeof item.values[c.id] === 'string' && item.values[c.id])
    ?? columns.find((c) => c.type === 'timeline' && (item.values[c.id] as Timeline | null)?.end);
  return filled ?? due ?? columns.find((c) => c.type === 'timeline');
}

/** The change that gives a task this due date. On a timeline it moves the end, and the start only if it would be later. */
export function setDue(columns: Column[], item: Item, due: string | null): Record<string, CellValue> {
  const c = dueSource(columns, item);
  if (!c) return {};
  if (c.type !== 'timeline' || !due) return { [c.id]: due };
  const start = (item.values[c.id] as Timeline | null)?.start;
  return { [c.id]: { start: start && start < due ? start : due, end: due } };
}

export function itemState(columns: Column[], item: Item) {
  const status = columns.find((c) => c.type === 'status');
  const label = status?.labels?.find((l) => l.id === item.values[status.id]);
  return { done: !!label?.done, blocked: isBlockedLabel(label), started: !!label && label.id !== 's_todo' };
}

/** Subtasks by the task they sit under. */
export function subtasksByParent(items: Item[]) {
  const kids = new Map<number, Item[]>();
  for (const i of items) if (i.parent_id) kids.set(i.parent_id, [...(kids.get(i.parent_id) ?? []), i]);
  return kids;
}

/**
 * A task's state with its subtasks folded in, so a task counts once however many subtasks it has.
 * Done is the task's own status. An open task is stuck or overdue when it, or any open subtask, is.
 */
export function rolledState(columns: Column[], item: Item, kids: Item[] = [], today = todayISO()) {
  const own = itemState(columns, item);
  const openKids = kids.filter((k) => !itemState(columns, k).done);
  const dues = [item, ...openKids].map((x) => dueDate(columns, x)).filter((d): d is string => !!d);
  return {
    done: own.done,
    blocked: !own.done && (own.blocked || openKids.some((k) => itemState(columns, k).blocked)),
    overdue: !own.done && dues.some((d) => d < today),
    started: own.started || kids.some((k) => itemState(columns, k).started),
    /** The soonest due date still ahead, across the task and its open subtasks. */
    next: own.done ? null : dues.filter((d) => d >= today).sort()[0] ?? null,
  };
}

/**
 * Hours that count for each task, without counting the same work twice: when any subtask of a task has
 * its own number, the subtasks' numbers count and the task's own is left out; otherwise the task's own counts.
 */
export function countedHours(items: Item[], col: Column | undefined): Map<number, number> {
  const out = new Map<number, number>();
  if (!col) return out;
  const num = (i: Item) => (typeof i.values[col.id] === 'number' ? (i.values[col.id] as number) : null);
  const split = new Set(items.filter((i) => i.parent_id && num(i) !== null).map((i) => i.parent_id!));
  for (const i of items) {
    const n = num(i);
    if (n === null || (!i.parent_id && split.has(i.id))) continue;
    out.set(i.id, n);
  }
  return out;
}

export function projectHealth(board: Pick<Board, 'columns' | 'overview'>, items: Item[], today = todayISO()): ProjectHealth {
  const hrs = hoursColumns(board.columns);
  const sum = (c?: Column) => [...countedHours(items, c).values()].reduce((s, n) => s + n, 0);
  let done = 0, overdue = 0, blocked = 0, started = 0;
  let next: string | null = null;
  const kids = subtasksByParent(items);
  // Progress counts tasks; their subtasks show on the task itself.
  const tasks = items.filter((i) => !i.parent_id);
  for (const i of tasks) {
    const s = rolledState(board.columns, i, kids.get(i.id), today);
    if (s.done) { done++; continue; }
    if (s.started) started++;
    if (s.blocked) blocked++;
    if (s.overdue) overdue++;
    if (s.next && (!next || s.next < next)) next = s.next;
  }
  const total = tasks.length;
  const progress = total ? done / total : 0;
  const goLive = board.overview?.go_live || '';
  const reasons: string[] = [];
  let status: Health = 'on_track';
  if (total && done === total) status = 'done';
  else {
    if (goLive && goLive < today) reasons.push('Go-live date has passed');
    if (overdue && overdue / Math.max(1, total - done) >= 0.25) reasons.push(`${overdue} of ${total - done} open tasks overdue`);
    if (reasons.length) status = 'behind';
    else {
      if (overdue) reasons.push(`${overdue} task${overdue === 1 ? '' : 's'} overdue`);
      if (blocked) reasons.push(`${blocked} task${blocked === 1 ? '' : 's'} stuck`);
      if (goLive && daysBetween(today, goLive) <= 14 && progress < 0.6) reasons.push(`Go-live in ${daysBetween(today, goLive)} days, ${Math.round(progress * 100)}% done`);
      if (reasons.length) status = 'at_risk';
      // Nothing begun and nothing wrong with the dates: the project simply hasn't started.
      else if (!started && !done && (!board.overview?.start || board.overview.start > today)) status = 'not_started';
    }
  }
  let nextDate = next, nextLabel = 'Next task due';
  if (goLive && goLive >= today && (!nextDate || goLive < nextDate)) { nextDate = goLive; nextLabel = 'Go-live'; }
  return { status, reasons, total, done, progress, overdue, blocked, estimate: sum(hrs.estimate), actual: sum(hrs.actual), nextDate, nextLabel };
}

export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}
