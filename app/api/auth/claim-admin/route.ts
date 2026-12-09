import { q } from '@/lib/db';
import { body, json, route, HttpError } from '@/lib/api';
import { adminSetupMatches, adminSetupOn } from '@/lib/admin-setup';

// Becomes an admin with the server's ADMIN_SETUP_CODE. Under /api/auth so view-only accounts can use it too.
export const POST = route(async (req, user) => {
  if (!adminSetupOn()) throw new HttpError(404, 'Admin setup is turned off');
  const b = await body<{ code?: string }>(req);
  if (!adminSetupMatches(b.code)) {
    await new Promise((r) => setTimeout(r, 1000));
    throw new HttpError(403, "That code isn't right");
  }
  if (user.role !== 'admin') await q("UPDATE wm_users SET role = 'admin', custom_role_id = NULL WHERE id = $1", [user.id]);
  return json({ ok: true });
});
