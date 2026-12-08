import { one } from '@/lib/db';
import { body, errorResponse, json, HttpError } from '@/lib/api';
import { checkPassword, createSession } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const b = await body(req);
    const email = String(b.email ?? '').trim().toLowerCase();
    const user = await one<{ id: number; password_hash: string }>('SELECT id, password_hash FROM wm_users WHERE email = $1', [email]);
    if (!user || !(await checkPassword(String(b.password ?? ''), user.password_hash))) throw new HttpError(401, 'Email or password is incorrect');
    await createSession(user.id);
    return json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
