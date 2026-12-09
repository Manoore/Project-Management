import { q } from '@/lib/db';
import { body, id, json, requireAdmin, route, HttpError } from '@/lib/api';
import type { Automation } from '@/lib/types';

export const PATCH = route(async (req, user, p) => {
  requireAdmin(user);
  const b = await body(req);
  const [a] = await q<Automation>('UPDATE wm_automations SET enabled = $1 WHERE id = $2 RETURNING id, board_id, trigger, action, enabled, runs', [b.enabled === true, id(p.id)]);
  if (!a) throw new HttpError(404, 'Automation not found');
  return json(a);
});

export const DELETE = route(async (_req, user, p) => {
  requireAdmin(user);
  await q('DELETE FROM wm_automations WHERE id = $1', [id(p.id)]);
  return json({ ok: true });
});
