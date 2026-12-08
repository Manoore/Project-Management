import { q } from '@/lib/db';
import { body, id, json, route, text } from '@/lib/api';
import { newId } from '@/lib/board-logic';

export const POST = route(async (req) => {
  const b = await body(req);
  const ws = id(b.workspace_id);
  const boards = await q<{ id: number }>('SELECT id FROM wm_boards WHERE workspace_id = $1 ORDER BY position LIMIT 5', [ws]);
  const widgets = [
    { id: newId('w'), type: 'numbers', title: 'Items', aggregate: 'count' },
    { id: newId('w'), type: 'list', title: 'Overdue', filter: 'overdue' },
  ];
  const [d] = await q('INSERT INTO wm_dashboards (workspace_id, name, board_ids, widgets) VALUES ($1,$2,$3,$4) RETURNING id',
    [ws, text(b.name, 'Dashboard name', 80), boards.map((x) => x.id), JSON.stringify(widgets)]);
  return json(d, 201);
});
