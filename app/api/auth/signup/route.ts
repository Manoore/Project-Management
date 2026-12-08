import { one } from '@/lib/db';
import { body, errorResponse, json, text, HttpError } from '@/lib/api';
import { createSession, createUser, hashPassword, signupBlocked, validPassword } from '@/lib/auth';
import { findLegacyAccount } from '@/lib/legacy';
import { seedIfEmpty } from '@/lib/board-logic';

export async function POST(req: Request) {
  try {
    const b = await body(req);
    const name = text(b.name, 'Name', 80);
    const email = text(b.email, 'Email', 200).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email');
    if (!validPassword(b.password)) throw new HttpError(400, 'Password must be at least 8 characters');
    if (await one('SELECT 1 FROM wm_users WHERE email = $1', [email])) throw new HttpError(409, 'An account with that email already exists. Sign in instead.');
    if (await one('SELECT 1 FROM wm_revoked_emails WHERE email = $1', [email])) throw new HttpError(403, 'This account was removed by an admin. Ask them to invite you again.');
    if (await findLegacyAccount(email)) throw new HttpError(409, 'You already have an account from the previous site. Sign in with your existing password, or use Forgot password.');
    const blocked = await signupBlocked(email);
    if (blocked) throw new HttpError(403, blocked);
    const id = await createUser(name, email, await hashPassword(b.password));
    await seedIfEmpty(id);
    await createSession(id);
    return json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
