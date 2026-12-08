// Project status worked out from the tasks themselves, so nobody has to set it in a meeting.
import type { Board, Column, Item, Label, Timeline } from './types';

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

export const todayISO = () => new Date().toISOString().slice(0, 10);

export function isBlockedLabel(l: Label | undefined) {
  return !!l && (l.id === 's_stuck' || /stuck|blocked/i.test(l.label));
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
  for (const c of columns) {
    const v = item.values[c.id];
    if (c.type === 'date' && typeof v === 'string' && v) return v;
  }
  for (const c of columns) {
    const v = item.values[c.id] as Timeline | null;
    if (c.type === 'timeline' && v?.end) return v.end;
  }
  return null;
}

export function itemState(columns: Column[], item: Item) {
  const status = columns.find((c) => c.type === 'status');
  const label = status?.labels?.find((l) => l.id === item.values[status.id]);
  return { done: !!label?.done, blocked: isBlockedLabel(label), started: !!label && label.id !== 's_todo' };
}

export function projectHealth(board: Pick<Board, 'columns' | 'overview'>, items: Item[], today = todayISO()): ProjectHealth {
  const hrs = hoursColumns(board.columns);
  const sum = (c?: Column) => (c ? items.reduce((s, i) => s + (typeof i.values[c.id] === 'number' ? (i.values[c.id] as number) : 0), 0) : 0);
  let done = 0, overdue = 0, blocked = 0, started = 0;
  let next: string | null = null;
  for (const i of items) {
    const s = itemState(board.columns, i);
    if (s.done) { done++; continue; }
    if (s.started) started++;
    if (s.blocked) blocked++;
    const d = dueDate(board.columns, i);
    if (d && d < today) overdue++;
    if (d && d >= today && (!next || d < next)) next = d;
  }
  const total = items.length;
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
