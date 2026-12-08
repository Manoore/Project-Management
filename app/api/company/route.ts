import { q } from '@/lib/db';
import { json, route } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { companyView } from '@/lib/company';
import type { Board, Item } from '@/lib/types';

export const GET = route(async () => {
  const [boards, items, users, settings] = await Promise.all([
    q<Board & { workspace_name: string }>(`SELECT b.id, b.workspace_id, b.name, b.description, b.columns, b.position, b.overview, w.name AS workspace_name
       FROM wm_boards b JOIN wm_workspaces w ON w.id = b.workspace_id ORDER BY w.position, b.position, b.id`),
    q<Item>('SELECT id, board_id, group_id, name, position, values, created_at, updated_at FROM wm_items'),
    q<{ id: number; name: string }>('SELECT id, name FROM wm_users'),
    getSettings(),
  ]);
  return json(companyView(boards, items, new Map(users.map((u) => [u.id, u.name])), settings.goals));
});
