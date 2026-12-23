// "Focus" narrows a project's task views to the tasks behind one number on its Overview,
// such as the overdue count or one phase's progress. It lives in the URL as ?only=<focus>.
import type { Column, Item } from './types';
import { dueDate, hoursColumns, itemState, rolledState, todayISO } from './health';

export type Focus = 'overdue' | 'stuck' | 'open' | 'done' | 'upcoming' | 'hours' | `phase:${number}`;

const LABELS: Record<string, string> = {
  overdue: 'Overdue tasks', stuck: 'Stuck tasks', open: 'Open tasks', done: 'Done tasks',
  upcoming: 'Open tasks with a due date ahead', hours: 'Tasks with hours',
};

export function parseFocus(v: string | null): Focus | null {
  if (!v) return null;
  if (v in LABELS) return v as Focus;
  return /^phase:\d+$/.test(v) ? (v as Focus) : null;
}

export function focusPhase(f: Focus | null): number | null {
  return f?.startsWith('phase:') ? Number(f.slice(6)) : null;
}

export function focusLabel(f: Focus, phaseTitle?: string) {
  return focusPhase(f) !== null ? `Phase: ${phaseTitle ?? 'removed'}` : LABELS[f];
}

/** kids: the item's subtasks, so a task counted as overdue or stuck because of a subtask shows up too. */
export function matchesFocus(f: Focus, columns: Column[], item: Item, today = todayISO(), kids: Item[] = []): boolean {
  const phase = focusPhase(f);
  if (phase !== null) return item.group_id === phase;
  const s = itemState(columns, item);
  if (!item.parent_id && kids.length && (f === 'stuck' || f === 'overdue')) {
    const r = rolledState(columns, item, kids, today);
    return f === 'stuck' ? r.blocked : r.overdue;
  }
  if (f === 'done') return s.done;
  if (f === 'hours') {
    const h = hoursColumns(columns);
    return [h.estimate, h.actual].some((c) => c && typeof item.values[c.id] === 'number' && (item.values[c.id] as number) > 0);
  }
  if (s.done) return false;
  if (f === 'open') return true;
  if (f === 'stuck') return s.blocked;
  const d = dueDate(columns, item);
  if (f === 'overdue') return !!d && d < today;
  return !!d && d >= today; // upcoming
}
