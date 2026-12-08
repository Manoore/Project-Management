import type { Column, Item, Label, Timeline, User } from '@/lib/types';

export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function parseDate(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export function fmtDate(d: Date) { return d.toISOString().slice(0, 10); }
export function addDays(s: string, n: number) { const d = parseDate(s); d.setUTCDate(d.getUTCDate() + n); return fmtDate(d); }
export function diffDays(a: string, b: string) { return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000); }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function shortDate(s: string) {
  const d = parseDate(s);
  const sameYear = d.getUTCFullYear() === new Date().getFullYear();
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}${sameYear ? '' : `, ${d.getUTCFullYear()}`}`;
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';
}

export function labelOf(col: Column | undefined, v: unknown): Label | undefined {
  return col?.labels?.find((l) => l.id === v);
}

export function isDone(item: Item, statusCol?: Column) {
  return !!statusCol && !!labelOf(statusCol, item.values[statusCol.id])?.done;
}

/** Best date for an item: the first date column, else the end of the first timeline. */
export function itemDue(item: Item, cols: Column[]): string | null {
  for (const c of cols) if (c.type === 'date' && item.values[c.id]) return item.values[c.id] as string;
  for (const c of cols) if (c.type === 'timeline' && item.values[c.id]) return (item.values[c.id] as Timeline).end;
  return null;
}

export function userMap(users: User[]) { return new Map(users.map((u) => [u.id, u])); }

export function relTime(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function fmtNumber(n: number, unit?: string) {
  const s = n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (!unit) return s;
  return unit === '$' || unit === '€' || unit === '£' ? `${unit}${s}` : `${s} ${unit}`;
}

/** Text color that stays readable on a label background. */
export function onColor(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.68 ? '#1d2430' : '#ffffff';
}
