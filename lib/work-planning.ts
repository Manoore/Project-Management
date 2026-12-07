import type { WorkItem } from './work-items';

export const attentionFilters = ['open', 'overdue', 'dueSoon', 'noDue', 'noEstimate', 'overEstimate'] as const;
export type AttentionFilter = '' | typeof attentionFilters[number];
export function localDay(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export function shiftDay(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function monthWindow(day: string, offset = 0) {
  const date = new Date(`${day.slice(0, 7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const start = date.toISOString().slice(0, 10);
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { start, end: shiftDay(next.toISOString().slice(0, 10), -1) };
}
export function calendarDays(month: string) {
  const { start } = monthWindow(month);
  const weekday = (new Date(`${start}T12:00:00Z`).getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => shiftDay(start, index - weekday));
}
export function isDeliveryWork(task: WorkItem) { return !task.taskType || ['Task', 'Request'].includes(task.taskType); }
export function isFinished(task: WorkItem) { return task.completed || task.status === 'Done'; }
export function matchesAttention(task: WorkItem, filter: AttentionFilter, today: string) {
  if (!filter) return true;
  if (!isDeliveryWork(task) || isFinished(task)) return false;
  const due = task.dueDate?.slice(0, 10);
  switch (filter) {
    case 'open': return true;
    case 'overdue': return Boolean(due && due < today);
    case 'dueSoon': return Boolean(due && due >= today && due <= shiftDay(today, 7));
    case 'noDue': return !due;
    case 'noEstimate': return !task.estimateMinutes;
    case 'overEstimate': return Boolean(task.estimateMinutes && (task.loggedMinutes || 0) > task.estimateMinutes);
  }
}
export function planningCounts(tasks: WorkItem[], today: string) {
  return Object.fromEntries(attentionFilters.map(filter => [filter, tasks.filter(task => matchesAttention(task, filter, today)).length])) as Record<typeof attentionFilters[number], number>;
}
export function taskSpan(task: WorkItem) {
  const start = (task.startDate || task.dueDate)?.slice(0, 10);
  const end = (task.dueDate || task.startDate)?.slice(0, 10);
  return start && end ? { start: start < end ? start : end, end: start < end ? end : start } : null;
}
export function overlapsWindow(task: WorkItem, start: string, end: string) {
  const span = taskSpan(task);
  return Boolean(span && span.start <= end && span.end >= start);
}
export function timelinePosition(task: WorkItem, start: string, end: string) {
  const span = taskSpan(task);
  if (!span || !overlapsWindow(task, start, end)) return null;
  const dayNumber = (day: string) => Date.parse(`${day}T12:00:00Z`) / 86400000;
  const days = dayNumber(end) - dayNumber(start) + 1;
  const from = Math.max(dayNumber(start), dayNumber(span.start));
  const to = Math.min(dayNumber(end), dayNumber(span.end));
  return { left: (from - dayNumber(start)) / days * 100, width: (to - from + 1) / days * 100, startsBefore: span.start < start, endsAfter: span.end > end };
}
