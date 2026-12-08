import { one, q } from '@/lib/db';
import { body, errorResponse, json, text, HttpError } from '@/lib/api';
import { createSession, hashPassword } from '@/lib/auth';
import { seedIfEmpty } from '@/lib/board-logic';
import { PALETTE } from '@/lib/types';

export async function POST(req: Request) {
  try {
    if (process.env.ALLOW_SIGNUP === 'false') {
      const any = await one('SELECT 1 FROM wm_users LIMIT 1');
      if (any) throw new HttpError(403, 'Sign-up is closed. Ask an admin for an account.');
    }
    const b = await body(req);
    const name = text(b.name, 'Name', 80);
    const email = text(b.email, 'Email', 200).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email');
    if (typeof b.password !== 'string' || b.password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
    if (await one('SELECT 1 FROM wm_users WHERE email = $1', [email])) throw new HttpError(409, 'An account with that email already exists');
    const count = await one<{ n: number }>('SELECT COUNT(*) AS n FROM wm_users');
    const [user] = await q<{ id: number }>('INSERT INTO wm_users (name, email, password_hash, color) VALUES ($1, $2, $3, $4) RETURNING id',
      [name, email, await hashPassword(b.password), PALETTE[(count?.n ?? 0) % 11]]);
    await seedIfEmpty(user.id);
    await createSession(user.id);
    return json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
