import { one, q } from '@/lib/db';
import { body, id, json, requireAdmin, route, HttpError } from '@/lib/api';

async function adminCount() {
  return (await one<{ n: number }>("SELECT COUNT(*) AS n FROM wm_users WHERE role = 'admin'"))?.n ?? 0;
}

export const PATCH = route(async (req, user, p) => {
  requireAdmin(user);
  const uid = id(p.id);
  const b = await body(req);
  if (!['admin', 'member', 'viewer'].includes(String(b.role))) throw new HttpError(400, 'Invalid role');
  const target = await one<{ role: string; email: string }>('SELECT role, email FROM wm_users WHERE id = $1', [uid]);
  if (!target) throw new HttpError(404, 'Person not found');
  if (target.role === 'admin' && b.role !== 'admin' && (await adminCount()) <= 1) throw new HttpError(400, 'Keep at least one admin');
  await q('UPDATE wm_users SET role = $1 WHERE id = $2', [b.role, uid]);
  return json({ ok: true });
});

export const DELETE = route(async (_req, user, p) => {
  requireAdmin(user);
  const uid = id(p.id);
  if (uid === user.id) throw new HttpError(400, "You can't remove yourself");
  const target = await one<{ role: string; email: string }>('SELECT role, email FROM wm_users WHERE id = $1', [uid]);
  if (!target) throw new HttpError(404, 'Person not found');
  if (target.role === 'admin' && (await adminCount()) <= 1) throw new HttpError(400, 'Keep at least one admin');
  // Remove them from every Person column, then delete the account (their updates stay, unattributed).
  await q(`UPDATE wm_items SET values = (
             SELECT jsonb_object_agg(k, CASE WHEN jsonb_typeof(v) = 'array' THEN COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(v) x WHERE x <> to_jsonb($1::int)), '[]'::jsonb) ELSE v END)
             FROM jsonb_each(values) AS e(k, v))
           WHERE values::text LIKE '%' || $1::text || '%' AND values <> '{}'::jsonb`, [uid]);
  // Remember the email so a login from the previous site can't recreate the account.
  await q('INSERT INTO wm_revoked_emails (email) VALUES ($1) ON CONFLICT DO NOTHING', [target.email.toLowerCase()]);
  await q('DELETE FROM wm_users WHERE id = $1', [uid]);
  return json({ ok: true });
});
