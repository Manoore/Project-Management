import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { one, q } from './db';
import type { User } from './types';

const derive = promisify(scrypt);
export const SESSION_COOKIE = 'loom_session';
const SESSION_DAYS = 30;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${((await derive(password, salt, 64)) as Buffer).toString('hex')}`;
}

export async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash || !/^[0-9a-f]{128}$/.test(hash)) return false;
  return timingSafeEqual((await derive(password, salt, 64)) as Buffer, Buffer.from(hash, 'hex'));
}

export async function createSession(userId: number) {
  const id = randomBytes(32).toString('hex');
  await q(`INSERT INTO wm_sessions (id, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '${SESSION_DAYS} days')`, [id, userId]);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, id, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_DAYS * 86400,
    secure: process.env.NODE_ENV === 'production' && !process.env.LOOM_INSECURE_COOKIES,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (id) await q('DELETE FROM wm_sessions WHERE id = $1', [id]);
  jar.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id) return null;
  return one<User>(
    `SELECT u.id, u.name, u.email, u.color FROM wm_sessions s JOIN wm_users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.expires_at > NOW()`, [id]);
}
