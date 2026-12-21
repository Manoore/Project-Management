import { q } from '@/lib/db';
import { json, route } from '@/lib/api';
import { companyView, phaseOwnerMap, type MyProject } from '@/lib/company';
import { getSettings } from '@/lib/auth';
import { dueDate, itemState, todayISO } from '@/lib/health';
import { myOrg } from '@/lib/org';
import type { Board, Item } from '@/lib/types';

/**
 * The projects a person owns, owns a phase in, has tasks in or watches, with the same health as Company view. Open to everyone.
 * ?scope=org widens it to everyone who reports to them, directly or further down.
 */
export const GET = route(async (req, user) => {
  const [boards, items, users, settings, phases, watches] = await Promise.all([
    q<Board & { workspace_name: string }>(`SELECT b.id, b.workspace_id, b.name, b.description, b.columns, b.position, b.overview, w.name AS workspace_name
       FROM wm_boards b JOIN wm_workspaces w ON w.id = b.workspace_id ORDER BY w.position, b.position, b.id`),
    q<Item>('SELECT id, board_id, group_id, name, position, values, created_at, updated_at FROM wm_items'),
    q<{ id: number; name: string; manager_id: number | null }>('SELECT id, name, manager_id FROM wm_users'),
    getSettings(),
    q<{ board_id: number; owner_id: number }>('SELECT board_id, owner_id FROM wm_groups WHERE owner_id IS NOT NULL'),
    q<{ board_id: number; user_id: number }>('SELECT board_id, user_id FROM wm_watchers'),
  ]);
  const org = new URL(req.url).searchParams.get('scope') === 'org';
  const who = org ? myOrg(users, user.id) : new Set([user.id]);
  const today = todayISO();
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const mine = new Map<number, { open: number; overdue: number }>();
  for (const i of items) {
    const b = boardById.get(i.board_id);
    if (!b) continue;
    const assigned = b.columns.some((c) => c.type === 'person' && ((i.values[c.id] as number[] | null) ?? []).some((u) => who.has(u)));
    if (!assigned) continue;
    const m = mine.get(b.id) ?? { open: 0, overdue: 0 };
    if (!itemState(b.columns, i).done) {
      m.open++;
      const d = dueDate(b.columns, i);
      if (d && d < today) m.overdue++;
    }
    mine.set(b.id, m);
  }
  const phaseOwned = new Set(phases.filter((p) => who.has(p.owner_id)).map((p) => p.board_id));
  const owned = new Set(boards.filter((b) => (b.overview?.owner_id && who.has(b.overview.owner_id)) || phaseOwned.has(b.id)).map((b) => b.id));
  // Only your own watches count, under My org too: it adds what your org owns or works on, not what each of them follows.
  const watched = new Set(watches.filter((w) => w.user_id === user.id).map((w) => w.board_id));
  const data = companyView(boards, items, new Map(users.map((u) => [u.id, u.name])), settings.goals, { phaseOwners: phaseOwnerMap(phases) });
  const projects: MyProject[] = data.goals.flatMap((g) => g.projects)
    .filter((p) => owned.has(p.id) || mine.has(p.id) || watched.has(p.id))
    .map((p) => ({ ...p, owned: owned.has(p.id), watching: watched.has(p.id), mine: mine.get(p.id) ?? { open: 0, overdue: 0 } }))
    .sort((a, b) => b.mine.overdue - a.mine.overdue || b.mine.open - a.mine.open || a.name.localeCompare(b.name));
  return json({ projects, org: org ? who.size - 1 : undefined });
});
