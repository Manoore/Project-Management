import { q, tx } from '@/lib/db';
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
  const [old] = await q<{ name: string }>('SELECT name FROM wm_workspaces WHERE id = $1', [id(p.id)]);
  await q('UPDATE wm_workspaces SET name = $1 WHERE id = $2', [name, id(p.id)]);
  if (old && old.name !== name) await audit(null, user, 'renamed', `department "${old.name}" to "${name}"`);
  return json({ ok: true });
});

/** The department and everything in it go to the trash, where an admin can restore them for 30 days. */
export const DELETE = route(async (_req, user, p) => {
  requireAdmin(user);
  await tx((c) => trashDepartment(c, id(p.id), user));
  return json({ ok: true });
});
