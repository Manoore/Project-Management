import { one, q } from '@/lib/db';
import { audit } from '@/lib/trash';
import { reportsUnder } from '@/lib/org';
import { body, id, json, route, HttpError } from '@/lib/api';

/** A person's department, reporting line and weekly hours for projects. Admins set all three; others only their own hours. */
export const PATCH = route(async (req, user, p) => {
  const uid = id(p.id);
  if (uid !== user.id && user.role !== 'admin') throw new HttpError(403, 'Only admins can change other people');
  const b = await body(req);
  if (b.department !== undefined) {
    // It decides which projects someone can open, so nobody moves themselves.
    if (user.role !== 'admin') throw new HttpError(403, 'Only admins set someone\'s department');
    const target = await one<{ name: string; department: string }>('SELECT name, department FROM wm_users WHERE id = $1', [uid]);
    if (!target) throw new HttpError(404, 'Person not found');
    const next = String(b.department).trim().slice(0, 80);
    if (next !== target.department) await audit(null, user, 'changed department', `${target.name} from ${target.department || 'none'} to ${next || 'none'}`);
    await q('UPDATE wm_users SET department = $1 WHERE id = $2', [next, uid]);
  }
  if (b.hours_per_week !== undefined) {
    const n = Number(b.hours_per_week);
    if (!Number.isFinite(n) || n < 0 || n > 80) throw new HttpError(400, 'Hours must be between 0 and 80');
    await q('UPDATE wm_users SET hours_per_week = $1 WHERE id = $2', [Math.round(n * 2) / 2, uid]);
  }
  if (b.manager_id !== undefined) {
    // Only admins set reporting lines, so nobody can move themselves out from under their manager.
    if (user.role !== 'admin') throw new HttpError(403, 'Only admins set who people report to');
    const mid = b.manager_id === null || b.manager_id === '' ? null : id(b.manager_id);
    if (mid !== null) {
      if (mid === uid) throw new HttpError(400, "Someone can't report to themselves");
      const all = await q<{ id: number; manager_id: number | null }>('SELECT id, manager_id FROM wm_users');
      if (!all.some((u) => u.id === mid)) throw new HttpError(404, 'Person not found');
      if (reportsUnder(all, uid).has(mid)) throw new HttpError(400, 'That would make a loop: they already report up to this person');
    }
    await q('UPDATE wm_users SET manager_id = $1 WHERE id = $2', [mid, uid]);
  }
  return json({ ok: true });
});
