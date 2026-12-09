// Company-wide pages a role can be given or denied. Boards, tasks and My week are open to everyone.
import type { User } from './types';

export const FEATURES = [
  { id: 'company', name: 'Company view', href: '/company' },
  { id: 'teams', name: 'Teams & workload', href: '/teams' },
  { id: 'handoffs', name: 'Handoffs', href: '/handoffs' },
  { id: 'scorecards', name: 'Scorecards & reviews', href: '/scorecards' },
  { id: 'report', name: 'CEO / COO report', href: '/report' },
  { id: 'ideas', name: 'Ideas', href: '/ideas' },
  { id: 'dashboards', name: 'Dashboards', href: '/dashboards' },
] as const;
export type Feature = (typeof FEATURES)[number]['id'];
export const FEATURE_IDS = FEATURES.map((f) => f.id) as Feature[];

/** Admins and people without a custom role have every feature. */
export function hasFeature(user: Pick<User, 'role' | 'features'>, ...any: Feature[]) {
  if (user.role === 'admin' || !user.features) return true;
  return any.some((f) => user.features!.includes(f));
}

export function cleanFeatures(input: unknown): Feature[] {
  return Array.isArray(input) ? FEATURE_IDS.filter((f) => input.includes(f)) : [];
}
