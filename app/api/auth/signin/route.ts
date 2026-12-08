import { one } from '@/lib/db';
import { body, errorResponse, json, HttpError } from '@/lib/api';
import { checkPassword, createSession, createUser } from '@/lib/auth';
import { findLegacyAccount, legacyRole } from '@/lib/legacy';
import { seedIfEmpty } from '@/lib/board-logic';

export async function POST(req: Request) {
  try {
    const b = await body(req);
    const email = String(b.email ?? '').trim().toLowerCase();
    const password = String(b.password ?? '');
    const wrong = new HttpError(401, 'Email or password is incorrect');
    const user = await one<{ id: number; password_hash: string }>('SELECT id, password_hash FROM wm_users WHERE email = $1', [email]);
    if (user) {
      if (!(await checkPassword(password, user.password_hash))) throw wrong;
      await createSession(user.id);
      return json({ ok: true });
    }
    // First sign-in with a login from the previous app: carry the account over with the same password.
    const legacy = await findLegacyAccount(email);
    if (!legacy || !(await checkPassword(password, legacy.password_hash))) throw wrong;
    const id = await createUser(legacy.name.slice(0, 80) || email, email, legacy.password_hash, legacyRole(legacy.role));
    await seedIfEmpty(id);
    await createSession(id);
    return json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
