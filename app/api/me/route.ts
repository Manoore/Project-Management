import { openBoards } from '@/lib/access';
import { q, one } from '@/lib/db';
import { body, json, route, HttpError } from '@/lib/api';
import { getSettings, mailReady } from '@/lib/auth';
import { adminSetupOn } from '@/lib/admin-setup';
import type { BoardSummary, DashboardSummary, User, Workspace } from '@/lib/types';

export const GET = route(async (_req, user) => {
  const open = await openBoards(user);
  const [users, allWorkspaces, allBoards, dashboards, unread] = await Promise.all([
    q<User>('SELECT id, name, email, color, role, department, hours_per_week, manager_id FROM wm_users ORDER BY name'),
    q<Workspace>('SELECT id, name, color FROM wm_workspaces ORDER BY position, id'),
    q<BoardSummary>('SELECT id, workspace_id, name, position FROM wm_boards ORDER BY position, id'),
    q<DashboardSummary>('SELECT id, workspace_id, name FROM wm_dashboards ORDER BY id'),
    one<{ n: number }>('SELECT COUNT(*) AS n FROM wm_notifications WHERE user_id = $1 AND NOT read AND ($2::int[] IS NULL OR board_id IS NULL OR board_id = ANY($2))', [user.id, open && [...open]]),
  ]);
  const boards = open ? allBoards.filter((b) => open.has(b.id)) : allBoards;
  // A folder whose projects are all closed to this person is left out, unless it is their own department's.
  const workspaces = allWorkspaces.filter((w) => !open || w.name.trim().toLowerCase() === user.department.trim().toLowerCase()
    || boards.some((b) => b.workspace_id === w.id) || !allBoards.some((b) => b.workspace_id === w.id));
  for (const w of workspaces) {
    w.boards = boards.filter((b) => b.workspace_id === w.id);
    w.dashboards = dashboards.filter((d) => d.workspace_id === w.id);
  }
  const s = await getSettings();
  return json({ user, users, workspaces, unread: unread?.n ?? 0, orgName: s.orgName, goals: s.goals, departments: s.departments, locations: s.locations, regionManagers: s.regionManagers ?? {}, statusLabels: s.statusLabels, priorityLabels: s.priorityLabels, handoffAccess: s.handoffAccess, adminSetup: user.role !== 'admin' && adminSetupOn(), timeZone: s.timeZone, emailDefault: s.emailDefault, mail: mailReady() });
});

/** A person's own choices: how they get notification emails (null follows the company default). */
export const PATCH = route(async (req, user) => {
  const b = await body(req);
  if (b.email_pref !== undefined) {
    if (b.email_pref !== null && !['instant', 'daily', 'off'].includes(String(b.email_pref))) throw new HttpError(400, 'Choose right away, daily or off');
    await q('UPDATE wm_users SET email_pref = $1 WHERE id = $2', [b.email_pref, user.id]);
  }
  return json({ ok: true });
});
