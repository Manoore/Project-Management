import { openBoards } from '@/lib/access';
import { q } from '@/lib/db';
import { rolledState, subtasksByParent, todayISO } from '@/lib/health';
import type { Board, DashboardCard, Item } from '@/lib/types';
import { body, id, json, route, text, requireFeature } from '@/lib/api';
import { newId } from '@/lib/board-logic';

export const POST = route(async (req, user) => {
  requireFeature(user, 'dashboards');
  const b = await body(req);
  const ws = id(b.workspace_id);
  const boards = await q<{ id: number }>('SELECT id FROM wm_boards WHERE workspace_id = $1 ORDER BY position LIMIT 5', [ws]);
  const widgets = [
    { id: newId('w'), type: 'numbers', title: 'Tasks', aggregate: 'count' },
    { id: newId('w'), type: 'list', title: 'Overdue', filter: 'overdue' },
  ];
  const [d] = await q('INSERT INTO wm_dashboards (workspace_id, name, board_ids, widgets) VALUES ($1,$2,$3,$4) RETURNING id',
    [ws, text(b.name, 'Dashboard name', 80), boards.map((x) => x.id), JSON.stringify(widgets)]);
  return json(d, 201);
});


/** Every dashboard with a short summary of what it covers, for the picker. */
export const GET = route(async (_req, user) => {
  requireFeature(user, 'dashboards');
  const open = await openBoards(user);
  const [dashboards, boards, items] = await Promise.all([
    q<{ id: number; name: string; board_ids: number[]; widgets: { type: string; title: string }[]; workspace_id: number; workspace: string; workspace_color: string }>(
      `SELECT d.id, d.name, d.board_ids, d.widgets, d.workspace_id, w.name AS workspace, w.color AS workspace_color
       FROM wm_dashboards d JOIN wm_workspaces w ON w.id = d.workspace_id ORDER BY w.position, d.id`),
    q<Board>('SELECT id, workspace_id, name, columns FROM wm_boards WHERE id IN (SELECT unnest(board_ids) FROM wm_dashboards) AND ($1::int[] IS NULL OR id = ANY($1))', [open && [...open]]),
    q<Item>('SELECT id, board_id, parent_id, values, updated_at FROM wm_items WHERE board_id IN (SELECT unnest(board_ids) FROM wm_dashboards) AND ($1::int[] IS NULL OR board_id = ANY($1))', [open && [...open]]),
  ]);
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const byBoard = new Map<number, Item[]>();
  for (const i of items) {
    const list = byBoard.get(i.board_id);
    if (list) list.push(i); else byBoard.set(i.board_id, [i]);
  }
  // A task counts once, with its subtasks' stuck and overdue folded in.
  const kids = subtasksByParent(items);
  const today = todayISO();
  const cards: DashboardCard[] = dashboards.map((d) => {
    const mine = d.board_ids.map((bid) => boardById.get(bid)).filter((b): b is Board => !!b);
    let total = 0, done = 0, overdue = 0, stuck = 0, updated: string | null = null;
    const people = new Set<number>();
    for (const b of mine) {
      for (const i of byBoard.get(b.id) ?? []) {
        if (i.parent_id) continue;
        total++;
        const s = rolledState(b.columns, i, kids.get(i.id), today);
        if (s.done) done++;
        else { if (s.overdue) overdue++; if (s.blocked) stuck++; }
        for (const c of b.columns) if (c.type === 'person') for (const u of (i.values[c.id] as number[] | null) ?? []) people.add(u);
        const at = new Date(i.updated_at).toISOString();
        if (!updated || at > updated) updated = at;
      }
    }
    return {
      id: d.id, name: d.name, workspace_id: d.workspace_id, workspace: d.workspace, workspace_color: d.workspace_color,
      boards: mine.map((b) => ({ id: b.id, name: b.name })), widgets: d.widgets.map((w) => w.title || w.type),
      items: total, done, overdue, stuck, people: people.size, updated_at: updated,
    };
  });
  return json(cards);
});
