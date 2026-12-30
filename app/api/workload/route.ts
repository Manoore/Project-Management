import { openBoards } from '@/lib/access';
import { q } from '@/lib/db';
import { json, route, requireFeature } from '@/lib/api';
import { workload, type WorkTask } from '@/lib/workload';
import { phaseOwnerMap } from '@/lib/company';
import { hasFeature } from '@/lib/features';
import { myOrg } from '@/lib/org';
import type { Board, Item } from '@/lib/types';

export const GET = route(async (_req, user) => {
  requireFeature(user, 'teams', 'report');
  const open = await openBoards(user);
  const [boards, items, users, waiting, phases] = await Promise.all([
    q<Board>('SELECT id, workspace_id, name, description, columns, position, overview FROM wm_boards ORDER BY position, id'),
    q<Item>('SELECT id, board_id, group_id, name, position, values, created_at, updated_at FROM wm_items'),
    q<{ id: number; name: string; department: string; hours_per_week: number; manager_id: number | null }>('SELECT id, name, department, hours_per_week, manager_id FROM wm_users'),
    q<{ to_user: number; n: number }>("SELECT to_user, COUNT(*)::int AS n FROM wm_handoffs WHERE status = 'open' AND to_user IS NOT NULL GROUP BY to_user"),
    q<{ board_id: number; owner_id: number }>('SELECT board_id, owner_id FROM wm_groups WHERE owner_id IS NOT NULL'),
  ]);
  const data = workload(boards, items, users, new Map(waiting.map((w) => [w.to_user, w.n])));
  const owners = phaseOwnerMap(phases);
  for (const p of data.projects) p.phase_owners = owners.get(p.id) ?? [];
  // A role without "All projects" sees only its own org: the person and everyone under them.
  if (!hasFeature(user, 'everyone')) {
    const org = myOrg(users, user.id);
    data.people = data.people.filter((p) => org.has(p.id));
    const boards = new Set(data.people.flatMap((p) => p.openTasks.map((t) => t.board_id)));
    data.projects = data.projects.filter((p) => boards.has(p.id) || (!!p.owner_id && org.has(p.owner_id)) || (p.phase_owners ?? []).some((id) => org.has(id)));
  }
  // Hours still count work in projects this person can't open, so who has room stays true; only the names are left out.
  if (open) {
    const hide = (t: WorkTask): WorkTask => (open.has(t.board_id) ? t : { ...t, id: 0, name: 'Work in another department', board_id: 0, board_name: '' });
    for (const p of data.people) { p.openTasks = p.openTasks.map(hide); p.tasks = p.tasks.map((w) => w.map(hide)); }
    data.projects = data.projects.filter((p) => open.has(p.id));
  }
  return json(data);
});
