import { q } from '@/lib/db';
import { json, route, requireFeature } from '@/lib/api';
import { assignedTasks } from '@/lib/assignments';
import type { Board, Item } from '@/lib/types';

export const GET = route(async (_req, user) => {
  requireFeature(user, 'teams', 'report');
  const [boards, groups, items, users] = await Promise.all([
    q<Board>('SELECT id, name, columns FROM wm_boards'),
    q<{ id: number; title: string }>('SELECT id, title FROM wm_groups'),
    q<Item>('SELECT id, board_id, group_id, name, values FROM wm_items'),
    q<{ id: number; department: string }>('SELECT id, department FROM wm_users'),
  ]);
  return json({ tasks: assignedTasks(boards, groups, items, users) });
});
