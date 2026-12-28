import { HttpError, json, route } from '@/lib/api';
import { q } from '@/lib/db';
import { addDaysISO, todayISO } from '@/lib/health';
import { reportsUnder } from '@/lib/org';
import { tasksOfPeople } from '@/lib/person-tasks';
import { FINISHED_DAYS, type TeamData } from '@/lib/team';
import type { Board, Item } from '@/lib/types';
import { workload } from '@/lib/workload';

/**
 * A manager's team and its tasks. ?scope=direct is the people who report to them, org is everyone further down too,
 * and all is the whole company, for admins.
 */
export const GET = route(async (req, user) => {
  const scope = new URL(req.url).searchParams.get('scope') ?? 'direct';
  if (!['direct', 'org', 'all'].includes(scope)) throw new HttpError(400, 'Unknown scope');
  if (scope === 'all' && user.role !== 'admin') throw new HttpError(403, 'Only admins can see everyone');
  const users = await q<{ id: number; name: string; department: string; hours_per_week: number; manager_id: number | null }>(
    'SELECT id, name, department, hours_per_week, manager_id FROM wm_users ORDER BY name');
  const under = reportsUnder(users, user.id);
  const team = users.filter((u) => scope === 'all' || (scope === 'org' ? under.has(u.id) : u.manager_id === user.id && u.id !== user.id));
  const tasks = await tasksOfPeople(team.map((u) => u.id), addDaysISO(todayISO(), -FINISHED_DAYS));
  // Hours need every task of those projects, because a task's hours can sit on its subtasks.
  const ids = [...new Set(tasks.filter((t) => !t.done && t.kind !== 'clinic').map((t) => t.board_id))];
  const [boards, items] = await Promise.all([
    q<Board>('SELECT id, workspace_id, name, columns, position, overview FROM wm_boards WHERE id = ANY($1)', [ids]),
    q<Item>('SELECT id, board_id, group_id, parent_id, name, position, values, created_at, updated_at FROM wm_items WHERE board_id = ANY($1)', [ids]),
  ]);
  const hours = new Map(workload(boards, items, team, new Map()).people.map((p) => [p.id, p.planned[0]]));
  const data: TeamData = {
    people: team.map((u) => ({ id: u.id, name: u.name, department: u.department, hours_per_week: Number(u.hours_per_week) || 0, planned: hours.get(u.id) ?? 0 })),
    tasks,
  };
  return json(data);
});
