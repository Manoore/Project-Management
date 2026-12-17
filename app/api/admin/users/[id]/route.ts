import { one, q } from '@/lib/db';
import { body, id, json, requireAdmin, route, HttpError } from '@/lib/api';
import { audit } from '@/lib/trash';

async function adminCount() {
  return (await one<{ n: number }>("SELECT COUNT(*) AS n FROM wm_users WHERE role = 'admin'"))?.n ?? 0;
}

export const PATCH = route(async (req, user, p) => {
  requireAdmin(user);
  const uid = id(p.id);
  const b = await body(req);
  // Either a built-in role, or a custom role whose base (can edit or view only) becomes the person's role.
  let role = String(b.role);
  let customId: number | null = null;
  if (b.custom_role_id !== undefined && b.custom_role_id !== null) {
    const r = await one<{ id: number; base: string }>('SELECT id, base FROM wm_roles WHERE id = $1', [id(b.custom_role_id)]);
    if (!r) throw new HttpError(404, 'Role not found');
    role = r.base; customId = r.id;
  }
  if (!['admin', 'member', 'viewer'].includes(role)) throw new HttpError(400, 'Invalid role');
  const target = await one<{ role: string; email: string; name: string; custom_role_id: number | null }>('SELECT role, email, name, custom_role_id FROM wm_users WHERE id = $1', [uid]);
  if (!target) throw new HttpError(404, 'Person not found');
  if (target.role === 'admin' && role !== 'admin' && (await adminCount()) <= 1) throw new HttpError(400, 'Keep at least one admin');
  await q('UPDATE wm_users SET role = $1, custom_role_id = $2 WHERE id = $3', [role, customId, uid]);
  if (target.role !== role || (target.custom_role_id ?? null) !== customId) {
    const named = customId ? (await one<{ name: string }>('SELECT name FROM wm_roles WHERE id = $1', [customId]))?.name : null;
    await audit(null, user, 'changed role', `${target.name} from ${target.role} to ${named ? `${named} (${role})` : role}`);
  }
  return json({ ok: true });
});

export const DELETE = route(async (_req, user, p) => {
  requireAdmin(user);
  const uid = id(p.id);
  if (uid === user.id) throw new HttpError(400, "You can't remove yourself");
  const target = await one<{ role: string; email: string; name: string }>('SELECT role, email, name FROM wm_users WHERE id = $1', [uid]);
  if (!target) throw new HttpError(404, 'Person not found');
  if (target.role === 'admin' && (await adminCount()) <= 1) throw new HttpError(400, 'Keep at least one admin');
  await audit(null, user, 'removed person', `${target.name} (${target.email})`);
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
