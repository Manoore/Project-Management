import { one } from '@/lib/db';
import { body, id, json, requireAdmin, route, HttpError } from '@/lib/api';
import { createResetLink, siteOrigin } from '@/lib/auth';

/** An admin can make a one-time reset link for a teammate who is locked out. */
export const POST = route(async (req, user) => {
  requireAdmin(user);
  const b = await body(req);
  const target = await one<{ id: number }>('SELECT id FROM wm_users WHERE id = $1', [id(b.user_id)]);
  if (!target) throw new HttpError(404, 'Person not found');
  return json(await createResetLink(target.id, siteOrigin(req) ?? new URL(req.url).origin));
});
