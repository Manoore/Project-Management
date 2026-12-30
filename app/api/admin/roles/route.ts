import { q } from '@/lib/db';
import { body, json, requireAdmin, route, text, HttpError } from '@/lib/api';
import { BUILT_IN_ROLE, cleanFeatures, isBuiltInRole } from '@/lib/features';

/** Creates a named role. It starts with every feature, so an admin only has to untick. */
export const POST = route(async (req, user) => {
  requireAdmin(user);
  const b = await body(req);
  const name = text(b.name, 'Role name', 60);
  if (isBuiltInRole(name)) throw new HttpError(400, BUILT_IN_ROLE);
  const base = b.base === 'viewer' ? 'viewer' : 'member';
  const features = b.features === undefined ? cleanFeatures(['company', 'teams', 'handoffs', 'scorecards', 'report', 'ideas', 'dashboards', 'everyone']) : cleanFeatures(b.features);
  const [r] = await q<{ id: number }>('INSERT INTO wm_roles (name, base, features) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING RETURNING id', [name, base, JSON.stringify(features)]);
  if (!r) throw new HttpError(409, 'A role with that name already exists');
  return json(r, 201);
});
