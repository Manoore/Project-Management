import { q } from '@/lib/db';
import { body, id, json, route, HttpError } from '@/lib/api';

/** A person's team and the hours a week they can give to projects. Admins can set anyone's; others only their own. */
export const PATCH = route(async (req, user, p) => {
  const uid = id(p.id);
  if (uid !== user.id && user.role !== 'admin') throw new HttpError(403, 'Only admins can change other people');
  const b = await body(req);
  if (b.department !== undefined) await q('UPDATE wm_users SET department = $1 WHERE id = $2', [String(b.department).trim().slice(0, 60), uid]);
  if (b.hours_per_week !== undefined) {
    const n = Number(b.hours_per_week);
    if (!Number.isFinite(n) || n < 0 || n > 80) throw new HttpError(400, 'Hours must be between 0 and 80');
    await q('UPDATE wm_users SET hours_per_week = $1 WHERE id = $2', [Math.round(n * 2) / 2, uid]);
  }
  return json({ ok: true });
});
