import { after } from 'next/server';
import { openBoards } from '@/lib/access';
import { q } from '@/lib/db';
import { json, route, requireFeature } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { companyView, narrowCompany, phaseOwnerMap } from '@/lib/company';
import { hasFeature } from '@/lib/features';
import { myOrg } from '@/lib/org';
import { HANDOFF_SELECT, handoffStuck, runTimedRules } from '@/lib/handoffs';
import type { Board, Handoff, Item } from '@/lib/types';
import { canSeeHandoff } from '@/lib/handoff-access';

export const GET = route(async (_req, user) => {
  requireFeature(user, 'company', 'report');
  // Alerts run after the response is sent, so a page never waits on them.
  after(() => runTimedRules());
  const open = await openBoards(user);
  const [boards, items, users, settings, phases] = await Promise.all([
    q<Board & { workspace_name: string }>(`SELECT b.id, b.workspace_id, b.name, b.description, b.columns, b.position, b.overview, w.name AS workspace_name
       FROM wm_boards b JOIN wm_workspaces w ON w.id = b.workspace_id WHERE ($1::int[] IS NULL OR b.id = ANY($1)) ORDER BY w.position, b.position, b.id`, [open && [...open]]),
    q<Item>('SELECT id, board_id, group_id, name, position, values, created_at, updated_at FROM wm_items WHERE ($1::int[] IS NULL OR board_id = ANY($1))', [open && [...open]]),
    q<{ id: number; name: string; manager_id: number | null }>('SELECT id, name, manager_id FROM wm_users'),
    getSettings(),
    q<{ board_id: number; owner_id: number }>('SELECT board_id, owner_id FROM wm_groups WHERE owner_id IS NOT NULL'),
  ]);
  const names = new Map(users.map((u) => [u.id, u.name]));
  let data = companyView(boards, items, names, settings.goals, { phaseOwners: phaseOwnerMap(phases), goalDetails: settings.goalDetails });
  // A role without "All projects" sees only its own org: the person and everyone under them.
  if (!hasFeature(user, 'everyone')) {
    const org = myOrg(users, user.id);
    data = narrowCompany(data, (p) => p.people.some((id) => org.has(id)));
  }
  const shown = new Set(data.goals.flatMap((g) => g.projects.map((p) => p.id)));
  const waiting = (await q<Handoff>(`${HANDOFF_SELECT} WHERE h.status = 'open' ORDER BY h.created_at`))
    .filter((h) => canSeeHandoff(h, user, settings.handoffAccess) && shown.has(h.board_id));
  const stuck = waiting.filter((h) => handoffStuck(h, settings.rules.stuckDays));
  data.totals.handoffs = waiting.length;
  data.goalDetails = settings.goalDetails ?? {};
  data.handoffBoards = waiting.map((h) => h.board_id);
  data.attention.unshift(...stuck.map((h) => ({
    board_id: h.board_id, kind: 'handoff' as const, title: h.ask,
    detail: `${h.from_team || names.get(h.from_user ?? 0) || 'A department'} to ${h.to_team || names.get(h.to_user ?? 0) || 'another department'} · ${h.board_name}`,
    href: '/handoffs',
  })));
  return json(data);
});
