import { cookies } from 'next/headers';
import { one, q } from '@/lib/db';
import { body, json, route, HttpError } from '@/lib/api';
import { checkPassword, hashPassword, SESSION_COOKIE, validPassword } from '@/lib/auth';

export const POST = route(async (req, user) => {
  const b = await body(req);
  const row = await one<{ password_hash: string }>('SELECT password_hash FROM wm_users WHERE id = $1', [user.id]);
  if (!row || !(await checkPassword(String(b.current ?? ''), row.password_hash))) throw new HttpError(400, 'Your current password is incorrect');
  if (!validPassword(b.password)) throw new HttpError(400, 'New password must be at least 8 characters');
  await q('UPDATE wm_users SET password_hash = $1 WHERE id = $2', [await hashPassword(b.password), user.id]);
  // Sign out other devices, keep this one.
  const current = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  await q('DELETE FROM wm_sessions WHERE user_id = $1 AND id <> $2', [user.id, current]);
  return json({ ok: true });
});
