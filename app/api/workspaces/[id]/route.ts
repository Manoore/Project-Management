import { tx } from '@/lib/db';
import { getSettings } from '@/lib/auth';
import { body, HttpError, id, json, requireAdmin, route, text } from '@/lib/api';
import { audit, trashDepartment } from '@/lib/trash';

/** Renaming or deleting a department changes it for everyone, so only admins can. */
export const PATCH = route(async (req, user, p) => {
  requireAdmin(user);
  const b = await body(req);
  const name = text(b.name, 'Department name', 80);
  const { departments } = await getSettings();
  if (departments.length && !departments.includes(name)) throw new HttpError(400, `"${name}" is not on the department list. Add it in Admin → Dropdown lists first.`);
  const old = await tx(async (c) => {
    const was = (await c.query<{ name: string }>('SELECT name FROM wm_workspaces WHERE id = $1 FOR UPDATE', [id(p.id)])).rows[0];
    await c.query('UPDATE wm_workspaces SET name = $1 WHERE id = $2', [name, id(p.id)]);
    // Its projects carry the department's name on their Overview, so they are renamed with it.
    if (was) await c.query(`UPDATE wm_boards SET overview = jsonb_set(overview, '{department}', to_jsonb($1::text))
      WHERE workspace_id = $2 AND lower(btrim(overview->>'department')) = lower(btrim($3))`, [name, id(p.id), was.name]);
    return was;
  });
  if (old && old.name !== name) await audit(null, user, 'renamed', `department "${old.name}" to "${name}"`);
  return json({ ok: true });
});

/** The department and everything in it go to the trash, where an admin can restore them for 30 days. */
export const DELETE = route(async (_req, user, p) => {
  requireAdmin(user);
  await tx((c) => trashDepartment(c, id(p.id), user));
  return json({ ok: true });
});
