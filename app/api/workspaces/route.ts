import { q } from '@/lib/db';
import { body, HttpError, json, route, text } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { PALETTE } from '@/lib/types';

/** Adds a department to the sidebar. Its name comes from the company's department list, once there is one. */
export const POST = route(async (req) => {
  const b = await body(req);
  const asked = text(b.name, 'Department name', 80);
  const { departments } = await getSettings();
  const name = departments.find((d) => d.trim().toLowerCase() === asked.toLowerCase());
  if (departments.length && !name) throw new HttpError(400, `"${asked}" is not on the department list. An admin can add it in Admin → Dropdown lists.`);
  // One that is already there is reused, so picking a department twice never makes two of it.
  const [there] = await q('SELECT id FROM wm_workspaces WHERE lower(btrim(name)) = lower($1) ORDER BY is_demo, id LIMIT 1', [name ?? asked]);
  if (there) return json(there);
  const [w] = await q('INSERT INTO wm_workspaces (name, color, position) VALUES ($1, $2, (SELECT COALESCE(MAX(position),0)+1 FROM wm_workspaces)) RETURNING id',
    [name ?? asked, PALETTE[Math.floor(Math.random() * 11)]]);
  return json(w, 201);
});
