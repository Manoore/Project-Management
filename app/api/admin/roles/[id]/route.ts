import { q, tx } from '@/lib/db';
import { body, id, json, requireAdmin, route, text, HttpError } from '@/lib/api';
import { BUILT_IN_ROLE, cleanFeatures, isBuiltInRole } from '@/lib/features';

export const PATCH = route(async (req, user, p) => {
  requireAdmin(user);
  const rid = id(p.id);
  const b = await body(req);
  await tx(async (c) => {
    const cur = (await c.query('SELECT id FROM wm_roles WHERE id = $1 FOR UPDATE', [rid])).rows[0];
    if (!cur) throw new HttpError(404, 'Role not found');
    if (b.name !== undefined) {
      if (isBuiltInRole(text(b.name, 'Role name', 60))) throw new HttpError(400, BUILT_IN_ROLE);
      const clash = (await c.query('SELECT 1 FROM wm_roles WHERE name = $1 AND id <> $2', [text(b.name, 'Role name', 60), rid])).rowCount;
      if (clash) throw new HttpError(409, 'A role with that name already exists');
      await c.query('UPDATE wm_roles SET name = $1 WHERE id = $2', [text(b.name, 'Role name', 60), rid]);
    }
    if (b.features !== undefined) await c.query('UPDATE wm_roles SET features = $1 WHERE id = $2', [JSON.stringify(cleanFeatures(b.features)), rid]);
    if (b.base !== undefined) {
      const base = b.base === 'viewer' ? 'viewer' : 'member';
      await c.query('UPDATE wm_roles SET base = $1 WHERE id = $2', [base, rid]);
      // Everyone in the role follows its edit level. Admins are never in a custom role.
      await c.query("UPDATE wm_users SET role = $1 WHERE custom_role_id = $2 AND role <> 'admin'", [base, rid]);
    }
  });
  return json({ ok: true });
});

/** Deleting a role leaves its people with every feature, at the edit level they had. */
export const DELETE = route(async (_req, user, p) => {
  requireAdmin(user);
  await q('DELETE FROM wm_roles WHERE id = $1', [id(p.id)]);
  return json({ ok: true });
});
