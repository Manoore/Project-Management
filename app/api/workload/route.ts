import { q } from '@/lib/db';
import { json, route, requireFeature } from '@/lib/api';
import { workload } from '@/lib/workload';
import type { Board, Item } from '@/lib/types';

export const GET = route(async (_req, user) => {
  requireFeature(user, 'teams', 'report');
  const [boards, items, users, waiting] = await Promise.all([
    q<Board>('SELECT id, workspace_id, name, description, columns, position, overview FROM wm_boards ORDER BY position, id'),
    q<Item>('SELECT id, board_id, group_id, name, position, values, created_at, updated_at FROM wm_items'),
    q<{ id: number; name: string; department: string; hours_per_week: number }>('SELECT id, name, department, hours_per_week FROM wm_users'),
    q<{ to_user: number; n: number }>("SELECT to_user, COUNT(*)::int AS n FROM wm_handoffs WHERE status = 'open' AND to_user IS NOT NULL GROUP BY to_user"),
  ]);
  return json(workload(boards, items, users, new Map(waiting.map((w) => [w.to_user, w.n]))));
});
