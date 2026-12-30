// The task list on "All my tasks" and "My team": what a row holds, which tasks are current, future or past, and the filters.
// No imports that run, so the browser, the API and the unit tests all share it.

/** delegated: a subtask of the person's own task that someone else has, or nobody yet. */
export type TaskKind = 'task' | 'subtask' | 'delegated' | 'clinic';
/** current: due by the end of this week, overdue, or already started. future: the rest of the open work. past: finished. */
export type When = 'current' | 'future' | 'past';
export const WHEN: { id: When; label: string; hint: string }[] = [
  { id: 'current', label: 'Current', hint: 'Overdue, due this week, or already started' },
  { id: 'future', label: 'Future', hint: 'Not started, due after this week or with no date' },
  { id: 'past', label: 'Past', hint: 'Finished' },
];

export interface ListedTask {
  /** Unique in the list: one clinic task is a row for each clinic it waits at. */
  key: string;
  id: number; kind: TaskKind; name: string; parent: string | null;
  board_id: number; board_name: string; phase: string;
  status: string; status_color: string; priority: string; priority_color: string;
  done: boolean; stuck: boolean; overdue: boolean; when: When;
  due: string | null;
  /** The day it was finished, in the company's time zone. */
  done_on: string | null;
  /** What was asked for the last time someone said they were stuck on it. */
  stuck_note: string;
  people: number[]; clinics: string[];
  /** Every subtask of this task, whoever has it. */
  subtasks?: ListedTask[];
}

export function whenOf(t: { done: boolean; started: boolean; due: string | null }, weekEnd: string): When {
  if (t.done) return 'past';
  return t.started || (t.due && t.due <= weekEnd) ? 'current' : 'future';
}

const shift = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** The Sunday that ends the week a day is in. */
export function endOfWeek(day: string) {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return shift(day, dow === 0 ? 0 : 7 - dow);
}

/** The Monday that starts the week a day is in, some weeks away: -1 is the week before. */
export const startOfWeek = (day: string, weeks = 0) => shift(endOfWeek(day), weeks * 7 - 6);

/** One card on the week calendar. A clinic task waiting at several clinics on one day is one card. */
export interface WeekCard { task: ListedTask; places: string[] }
export interface WeekPlan { days: { day: string; cards: WeekCard[] }[]; overdue: WeekCard[]; undated: number }

/**
 * A person's own work laid out on the seven days from `monday`, by due date. Finished work with no due date sits on the day it was finished.
 * The week that holds today also lists what is overdue from earlier weeks; `undated` counts open work with no due date.
 */
export function weekPlan(tasks: ListedTask[], monday: string, today: string): WeekPlan {
  const own = tasks.filter((t) => t.kind !== 'delegated');
  const cards = (list: ListedTask[]) => {
    const out = new Map<string, WeekCard>();
    for (const t of list) {
      const key = t.kind === 'clinic' ? `clinic|${t.id}|${t.due}|${t.status}` : t.key;
      const card = out.get(key) ?? { task: t, places: [] };
      if (t.kind === 'clinic') card.places.push(...t.clinics);
      out.set(key, card);
    }
    return [...out.values()].sort((a, b) => Number(a.task.done) - Number(b.task.done) || (a.task.due ?? '').localeCompare(b.task.due ?? '') || a.task.name.localeCompare(b.task.name));
  };
  const dayOf = (t: ListedTask) => t.due ?? t.done_on;
  return {
    days: Array.from({ length: 7 }, (_, i) => shift(monday, i)).map((day) => ({ day, cards: cards(own.filter((t) => dayOf(t) === day)) })),
    overdue: monday === startOfWeek(today) ? cards(own.filter((t) => t.overdue && t.due! < monday)) : [],
    undated: own.filter((t) => !t.done && !t.due).length,
  };
}

export type DatePick = '' | 'overdue' | 'today' | 'week' | 'next_week' | 'next30' | 'none' | 'done7' | 'done30' | 'between';
export const DATE_PICKS: { value: DatePick; label: string }[] = [
  { value: 'overdue', label: 'Overdue' }, { value: 'today', label: 'Due today' }, { value: 'week', label: 'Due this week' },
  { value: 'next_week', label: 'Due next week' }, { value: 'next30', label: 'Due in the next 30 days' }, { value: 'none', label: 'No due date' },
  { value: 'done7', label: 'Finished in the last 7 days' }, { value: 'done30', label: 'Finished in the last 30 days' },
  { value: 'between', label: 'Due between…' },
];
/** Status choices that gather more than one label, since projects can name their statuses differently. */
export const ANY_OPEN = '*open';
export const ANY_STUCK = '*stuck';

export interface TaskFilter {
  when: '' | When; text: string; kind: '' | 'own' | TaskKind; status: string; priority: string; project: string; clinic: string; person: string;
  date: DatePick; from: string; to: string;
}
export const NO_TASK_FILTER: TaskFilter = { when: '', text: '', kind: '', status: '', priority: '', project: '', clinic: '', person: '', date: '', from: '', to: '' };

/** Whether anything besides the Current / Future / Past switch is narrowing the list. */
export const isNarrowed = (f: TaskFilter) => Object.entries(f).some(([k, v]) => k !== 'when' && k !== 'from' && k !== 'to' && !!String(v).trim());

function dateFits(t: ListedTask, f: TaskFilter, today: string) {
  const open = (from: string, to: string) => !t.done && !!t.due && t.due >= from && t.due <= to;
  const finished = (days: number) => t.done && !!t.done_on && t.done_on > shift(today, -days);
  switch (f.date) {
    case 'overdue': return t.overdue;
    case 'today': return open(today, today);
    case 'week': return open(today, endOfWeek(today));
    case 'next_week': { const end = endOfWeek(today); return open(shift(end, 1), shift(end, 7)); }
    case 'next30': return open(today, shift(today, 30));
    case 'none': return !t.due;
    case 'done7': return finished(7);
    case 'done30': return finished(30);
    // Finished tasks count here too, so a past month can be looked up.
    case 'between': return (!f.from && !f.to) || (!!t.due && (!f.from || t.due >= f.from) && (!f.to || t.due <= f.to));
    default: return true;
  }
}

/** Everything but the Current / Future / Past switch, which shows its own counts. */
export function fitsFilter(t: ListedTask, f: TaskFilter, today: string) {
  const text = f.text.trim().toLowerCase();
  return (!text || t.name.toLowerCase().includes(text) || !!t.parent?.toLowerCase().includes(text))
    // Other people's subtasks only show when asked for; everything else in the list is the person's own work.
    && (!f.kind ? t.kind !== 'delegated' : f.kind === 'own' ? t.kind === 'task' || t.kind === 'subtask' : t.kind === f.kind)
    && (!f.status || (f.status === ANY_OPEN ? !t.done : f.status === ANY_STUCK ? t.stuck : t.status === f.status))
    && (!f.priority || t.priority === f.priority)
    && (!f.project || String(t.board_id) === f.project)
    && (!f.clinic || t.clinics.includes(f.clinic))
    && (!f.person || t.people.includes(Number(f.person)))
    && dateFits(t, f, today);
}

export interface TaskCounts { open: number; overdue: number; stuck: number; week: number; later: number; finished: number; clinicOpen: number; clinicLate: number }
/** Clinic items are counted apart: one step can wait at dozens of clinics and would drown out the rest. */
export function countTasks(tasks: ListedTask[], today: string): TaskCounts {
  const own = tasks.filter((t) => t.kind === 'task' || t.kind === 'subtask');
  const clinic = tasks.filter((t) => t.kind === 'clinic');
  const n = (p: Partial<TaskFilter>) => own.filter((t) => fitsFilter(t, { ...NO_TASK_FILTER, ...p }, today)).length;
  const open = n({ status: ANY_OPEN }), overdue = n({ date: 'overdue' }), week = n({ date: 'week' });
  return { open, overdue, week, later: open - overdue - week, stuck: n({ status: ANY_STUCK }), finished: n({ date: 'done7' }), clinicOpen: clinic.length, clinicLate: clinic.filter((t) => t.overdue).length };
}
