import { createHash, timingSafeEqual } from 'crypto';

/**
 * ADMIN_SETUP_CODE, set on the server (for example in Vercel), lets whoever knows it make
 * their own signed-in account an admin. Short codes are ignored so they can't be guessed.
 */
export function adminSetupOn() {
  return (process.env.ADMIN_SETUP_CODE ?? '').trim().length >= 16;
}

export function adminSetupMatches(code: unknown) {
  if (!adminSetupOn() || typeof code !== 'string') return false;
  const digest = (s: string) => createHash('sha256').update(s.trim()).digest();
  return timingSafeEqual(digest(code), digest(process.env.ADMIN_SETUP_CODE ?? ''));
}
