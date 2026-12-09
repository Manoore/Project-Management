// Who can see a handoff, and which teams may hand work to which. Used on the server and in the browser.
import type { Handoff, HandoffAccess, User } from './types';

type Viewer = Pick<User, 'id' | 'role' | 'department'>;

/** Whether this person may open the Handoffs page at all. */
export function canOpenHandoffs(user: Viewer, a: HandoffAccess) {
  return user.role === 'admin' || a.visibility !== 'admins';
}

/** Whether this person may see one handoff. Admins see every handoff. */
export function canSeeHandoff(h: Pick<Handoff, 'from_user' | 'to_user' | 'from_team' | 'to_team'>, user: Viewer, a: HandoffAccess) {
  if (user.role === 'admin' || a.visibility === 'everyone') return true;
  if (a.visibility === 'admins') return false;
  if (h.from_user === user.id || h.to_user === user.id) return true;
  return !!user.department && (h.from_team === user.department || h.to_team === user.department);
}

/** Teams that `from` may hand work to. Null means any team. */
export function handoffTargets(a: HandoffAccess, from: string): string[] | null {
  if (!a.restrict) return null;
  const out = new Set<string>();
  for (const r of a.routes) {
    if (r.from === from) out.add(r.to);
    if (r.both && r.to === from) out.add(r.from);
  }
  return [...out];
}

export function routeAllows(a: HandoffAccess, from: string, to: string) {
  const t = handoffTargets(a, from);
  return t === null || t.includes(to);
}

export function cleanHandoffAccess(input: unknown, cur: HandoffAccess): HandoffAccess {
  const v = (input ?? {}) as Partial<HandoffAccess>;
  const visibility = v.visibility === 'admins' || v.visibility === 'everyone' || v.visibility === 'involved' ? v.visibility : cur.visibility;
  const seen = new Set<string>();
  const routes = (Array.isArray(v.routes) ? v.routes : cur.routes)
    .map((r) => ({ from: String(r?.from ?? '').trim().slice(0, 80), to: String(r?.to ?? '').trim().slice(0, 80), both: r?.both === true }))
    .filter((r) => r.from && r.to && r.from !== r.to && !seen.has(`${r.from}>${r.to}`) && seen.add(`${r.from}>${r.to}`))
    .slice(0, 100);
  return { visibility, restrict: typeof v.restrict === 'boolean' ? v.restrict : cur.restrict, routes };
}
