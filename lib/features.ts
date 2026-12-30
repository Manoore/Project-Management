// Company-wide pages a role can be given or denied. Boards, tasks and My tasks are open to everyone.
import type { User } from './types';

export const FEATURES = [
  { id: 'company', name: 'Company view', href: '/company' },
  { id: 'teams', name: 'Workload', href: '/teams' },
  { id: 'handoffs', name: 'Handoffs', href: '/handoffs' },
  { id: 'scorecards', name: 'Scorecards & reviews', href: '/scorecards' },
  { id: 'report', name: 'CEO / COO report', href: '/report' },
  { id: 'ideas', name: 'Ideas', href: '/ideas' },
  { id: 'dashboards', name: 'Dashboards', href: '/dashboards' },
  // Not a page: without it, Company view and Workload show only the person's own org (them and everyone under them).
  { id: 'everyone', name: 'All projects, not just their org', href: '/company' },
] as const;
/**
 * Company goals are hidden, not removed: projects keep the goal they have and Admin keeps the list. Set this to true to
 * bring back the field on the Overview, the list in Admin, the Goal filter and "By goal" in the report. The help text,
 * the New project note and row 7 of the sample sheet (public/planascend-project-sheet.xlsx) were changed to match.
 */
export const SHOW_GOALS: boolean = false;

export type Feature = (typeof FEATURES)[number]['id'];
export const FEATURE_IDS = FEATURES.map((f) => f.id) as Feature[];

/** Admins and people without a custom role have every feature. */
export function hasFeature(user: Pick<User, 'role' | 'features' | 'off'>, ...any: Feature[]) {
  const on = any.filter((f) => !user.off?.includes(f));
  if (!on.length) return false;
  if (user.role === 'admin' || !user.features) return true;
  return on.some((f) => user.features!.includes(f));
}

/** Admin, Member and Viewer are always there, so a role of your own can't take one of their names and look like it. */
export const isBuiltInRole = (name: string) => ['admin', 'member', 'viewer'].includes(name.trim().toLowerCase());
export const BUILT_IN_ROLE = 'Admin, Member and Viewer are already there for everyone. Pick another name for your own role.';

export function cleanFeatures(input: unknown): Feature[] {
  return Array.isArray(input) ? FEATURE_IDS.filter((f) => input.includes(f)) : [];
}
