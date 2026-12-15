import { after } from 'next/server';
import { q } from '@/lib/db';
import { json, route, requireFeature } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { companyView, phaseOwnerMap } from '@/lib/company';
import { HANDOFF_SELECT, handoffStuck, runTimedRules } from '@/lib/handoffs';
import type { Board, Handoff, Item } from '@/lib/types';
import { canSeeHandoff } from '@/lib/handoff-access';

export const GET = route(async (_req, user) => {
  requireFeature(user, 'company', 'report');
  // Alerts run after the response is sent, so a page never waits on them.
  after(() => runTimedRules());
  const [boards, items, users, settings, phases] = await Promise.all([
    q<Board & { workspace_name: string }>(`SELECT b.id, b.workspace_id, b.name, b.description, b.columns, b.position, b.overview, w.name AS workspace_name
       FROM wm_boards b JOIN wm_workspaces w ON w.id = b.workspace_id ORDER BY w.position, b.position, b.id`),
    q<Item>('SELECT id, board_id, group_id, name, position, values, created_at, updated_at FROM wm_items'),
    q<{ id: number; name: string }>('SELECT id, name FROM wm_users'),
    getSettings(),
    q<{ board_id: number; owner_id: number }>('SELECT board_id, owner_id FROM wm_groups WHERE owner_id IS NOT NULL'),
  ]);
  const names = new Map(users.map((u) => [u.id, u.name]));
  const data = companyView(boards, items, names, settings.goals, { phaseOwners: phaseOwnerMap(phases), goalDetails: settings.goalDetails });
  const open = (await q<Handoff>(`${HANDOFF_SELECT} WHERE h.status = 'open' ORDER BY h.created_at`))
    .filter((h) => canSeeHandoff(h, user, settings.handoffAccess));
  const stuck = open.filter((h) => handoffStuck(h, settings.rules.stuckDays));
  data.totals.handoffs = open.length;
  data.handoffBoards = open.map((h) => h.board_id);
  data.attention.unshift(...stuck.map((h) => ({
    board_id: h.board_id, kind: 'handoff' as const, title: h.ask,
    detail: `${h.from_team || names.get(h.from_user ?? 0) || 'A department'} to ${h.to_team || names.get(h.to_user ?? 0) || 'another department'} · ${h.board_name}`,
    href: '/handoffs',
  })));
  return json(data);
});
