import { q } from '@/lib/db';
import { body, id, json, route, text } from '@/lib/api';

export const PATCH = route(async (req, _u, p) => {
  const b = await body(req);
  await q('UPDATE wm_workspaces SET name = $1 WHERE id = $2', [text(b.name, 'Department name', 80), id(p.id)]);
  return json({ ok: true });
});

export const DELETE = route(async (_req, _u, p) => {
  await q('DELETE FROM wm_workspaces WHERE id = $1', [id(p.id)]);
  return json({ ok: true });
});
