import { openBoards } from '@/lib/access';
import { q } from '@/lib/db';
import { body, id, json, route, text, HttpError, requireFeature } from '@/lib/api';
import type { Board, Dashboard, Group, Item, Widget } from '@/lib/types';

const WIDGETS = ['numbers', 'chart', 'battery', 'workload', 'list'];

export const GET = route(async (_req, user, p) => {
  requireFeature(user, 'dashboards');
  const [dashboard] = await q<Dashboard>('SELECT id, workspace_id, name, board_ids, widgets FROM wm_dashboards WHERE id = $1', [id(p.id)]);
  if (!dashboard) throw new HttpError(404, 'Dashboard not found');
  // A shared dashboard shows each person only the projects they can open.
  const open = await openBoards(user, dashboard.board_ids);
  const ids = dashboard.board_ids.filter((b) => !open || open.has(b));
  const [boards, groups, items] = await Promise.all([
    q<Board>('SELECT id, workspace_id, name, description, columns, position FROM wm_boards WHERE id = ANY($1) ORDER BY position', [ids]),
    q<Group>('SELECT id, board_id, title, color, position, owner_id FROM wm_groups WHERE board_id = ANY($1) ORDER BY position', [ids]),
    q<Item>('SELECT id, board_id, group_id, name, position, values, created_at, updated_at FROM wm_items WHERE board_id = ANY($1) ORDER BY position', [ids]),
  ]);
  return json({ dashboard, boards, groups, items });
});

export const PATCH = route(async (req, user, p) => {
  requireFeature(user, 'dashboards');
  const did = id(p.id);
  const b = await body(req);
  if (b.name !== undefined) await q('UPDATE wm_dashboards SET name = $1 WHERE id = $2', [text(b.name, 'Dashboard name', 80), did]);
  if (b.board_ids !== undefined) {
    if (!Array.isArray(b.board_ids) || b.board_ids.length > 50) throw new HttpError(400, 'Invalid boards');
    await q('UPDATE wm_dashboards SET board_ids = $1 WHERE id = $2', [b.board_ids.map(id), did]);
  }
  if (b.widgets !== undefined) {
    if (!Array.isArray(b.widgets) || b.widgets.length > 30) throw new HttpError(400, 'Invalid widgets');
    const widgets: Widget[] = (b.widgets as Widget[]).map((w) => {
      if (!WIDGETS.includes(w.type)) throw new HttpError(400, 'Unknown widget');
      return {
        id: String(w.id).slice(0, 40), type: w.type, title: String(w.title ?? '').slice(0, 80) || 'Widget',
        ...(w.columnId ? { columnId: String(w.columnId) } : {}),
        ...(w.chart === 'pie' || w.chart === 'bar' ? { chart: w.chart } : {}),
        ...(['count', 'sum', 'avg'].includes(w.aggregate ?? '') ? { aggregate: w.aggregate } : {}),
        ...(['overdue', 'due_week', 'all'].includes(w.filter ?? '') ? { filter: w.filter } : {}),
      };
    });
    await q('UPDATE wm_dashboards SET widgets = $1 WHERE id = $2', [JSON.stringify(widgets), did]);
  }
  return json({ ok: true });
});

export const DELETE = route(async (_req, user, p) => {
  requireFeature(user, 'dashboards');
  await q('DELETE FROM wm_dashboards WHERE id = $1', [id(p.id)]);
  return json({ ok: true });
});
