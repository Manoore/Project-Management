import { q, one } from '@/lib/db';
import { json, route } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { adminSetupOn } from '@/lib/admin-setup';
import type { BoardSummary, DashboardSummary, User, Workspace } from '@/lib/types';

export const GET = route(async (_req, user) => {
  const [users, workspaces, boards, dashboards, unread] = await Promise.all([
    q<User>('SELECT id, name, email, color, role, department, hours_per_week, manager_id FROM wm_users ORDER BY name'),
    q<Workspace>('SELECT id, name, color FROM wm_workspaces ORDER BY position, id'),
    q<BoardSummary>('SELECT id, workspace_id, name, position FROM wm_boards ORDER BY position, id'),
    q<DashboardSummary>('SELECT id, workspace_id, name FROM wm_dashboards ORDER BY id'),
    one<{ n: number }>('SELECT COUNT(*) AS n FROM wm_notifications WHERE user_id = $1 AND NOT read', [user.id]),
  ]);
  for (const w of workspaces) {
    w.boards = boards.filter((b) => b.workspace_id === w.id);
    w.dashboards = dashboards.filter((d) => d.workspace_id === w.id);
  }
  const s = await getSettings();
  return json({ user, users, workspaces, unread: unread?.n ?? 0, orgName: s.orgName, goals: s.goals, departments: s.departments, locations: s.locations, statusLabels: s.statusLabels, priorityLabels: s.priorityLabels, handoffAccess: s.handoffAccess, adminSetup: user.role !== 'admin' && adminSetupOn() });
});
