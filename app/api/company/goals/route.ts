import { q } from '@/lib/db';
import { body, json, route, HttpError } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import type { GoalDetail } from '@/lib/types';

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

/** Sets a company goal's owner and measure. Admins can set any; a goal's owner can update its measure. */
export const PATCH = route(async (req, user) => {
  const b = await body(req);
  const name = str(b.name, 80);
  const s = await getSettings();
  if (!s.goals.includes(name)) throw new HttpError(404, 'That company goal is not in Admin → Dropdown lists');
  const cur: GoalDetail = s.goalDetails?.[name] ?? { owner_id: null, measure: '', target: '', current: '', updated_at: null };
  const isAdmin = user.role === 'admin';
  if (!isAdmin && cur.owner_id !== user.id) throw new HttpError(403, 'Only an admin or the goal owner can change this');
  const next: GoalDetail = { ...cur };
  if (b.owner_id !== undefined) {
    if (!isAdmin) throw new HttpError(403, 'Only an admin can change who owns a company goal');
    const oid = b.owner_id === null || b.owner_id === '' ? null : Number(b.owner_id);
    if (oid !== null && !(Number.isInteger(oid) && (await q('SELECT 1 FROM wm_users WHERE id = $1', [oid])).length)) throw new HttpError(404, 'Person not found');
    next.owner_id = oid;
  }
  if (b.measure !== undefined) next.measure = str(b.measure, 120);
  if (b.target !== undefined) next.target = str(b.target, 40);
  if (b.current !== undefined && str(b.current, 40) !== cur.current) { next.current = str(b.current, 40); next.updated_at = new Date().toISOString(); }
  // Read-modify-write in one statement, so two goals saved at once don't overwrite each other.
  await q(`INSERT INTO wm_settings (key, value) VALUES ('goalDetails', jsonb_build_object($1::text, $2::jsonb))
           ON CONFLICT (key) DO UPDATE SET value = wm_settings.value || jsonb_build_object($1::text, $2::jsonb)`, [name, JSON.stringify(next)]);
  return json(next);
});
