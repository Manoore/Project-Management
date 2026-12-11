import { q } from '@/lib/db';
import { json, route } from '@/lib/api';
import { companyView, type MyProject } from '@/lib/company';
import { getSettings } from '@/lib/auth';
import { dueDate, itemState, todayISO } from '@/lib/health';
import type { Board, Item } from '@/lib/types';

/** The projects a person owns or has tasks in, with the same health as Company view. Open to everyone. */
export const GET = route(async (_req, user) => {
  const [boards, items, users, settings] = await Promise.all([
    q<Board & { workspace_name: string }>(`SELECT b.id, b.workspace_id, b.name, b.description, b.columns, b.position, b.overview, w.name AS workspace_name
       FROM wm_boards b JOIN wm_workspaces w ON w.id = b.workspace_id ORDER BY w.position, b.position, b.id`),
    q<Item>('SELECT id, board_id, group_id, name, position, values, created_at, updated_at FROM wm_items'),
    q<{ id: number; name: string }>('SELECT id, name FROM wm_users'),
    getSettings(),
  ]);
  const today = todayISO();
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const mine = new Map<number, { open: number; overdue: number }>();
  for (const i of items) {
    const b = boardById.get(i.board_id);
    if (!b) continue;
    const assigned = b.columns.some((c) => c.type === 'person' && ((i.values[c.id] as number[] | null) ?? []).includes(user.id));
    if (!assigned) continue;
    const m = mine.get(b.id) ?? { open: 0, overdue: 0 };
    if (!itemState(b.columns, i).done) {
      m.open++;
      const d = dueDate(b.columns, i);
      if (d && d < today) m.overdue++;
    }
    mine.set(b.id, m);
  }
  const owned = new Set(boards.filter((b) => b.overview?.owner_id === user.id).map((b) => b.id));
  const data = companyView(boards, items, new Map(users.map((u) => [u.id, u.name])), settings.goals);
  const projects: MyProject[] = data.goals.flatMap((g) => g.projects)
    .filter((p) => owned.has(p.id) || mine.has(p.id))
    .map((p) => ({ ...p, owned: owned.has(p.id), mine: mine.get(p.id) ?? { open: 0, overdue: 0 } }))
    .sort((a, b) => b.mine.overdue - a.mine.overdue || b.mine.open - a.mine.open || a.name.localeCompare(b.name));
  return json({ projects });
});
