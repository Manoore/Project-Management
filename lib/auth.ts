import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { one, q } from './db';
import { cleanFeatures } from './features';
import { setCompanyTimeZone } from './health';
import { DEFAULT_SETTINGS, PALETTE, PRIORITY_LABELS, STATUS_LABELS, type Label, type Settings, type User } from './types';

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
  const user = await one<User & { off: unknown; tz?: unknown }>(
    `SELECT u.id, u.name, u.email, u.color, u.role, u.department, u.hours_per_week, u.manager_id, u.email_pref,
            u.custom_role_id, r.name AS role_name, CASE WHEN u.role = 'admin' THEN NULL ELSE r.features END AS features,
            (SELECT value FROM wm_settings WHERE key = 'pagesOff') AS off,
            u.role <> 'admin' AND COALESCE((SELECT value = 'true'::jsonb FROM wm_settings WHERE key = 'limitByDepartment'), FALSE) AS limited,
            (SELECT value FROM wm_settings WHERE key = 'timeZone') AS tz
     FROM wm_sessions s JOIN wm_users u ON u.id = s.user_id LEFT JOIN wm_roles r ON r.id = u.custom_role_id
     WHERE s.id = $1 AND s.expires_at > NOW()`, [id]);
  if (!user) return null;
  // Every signed-in request reads the company's time zone here, so today's date is right for the whole request.
  setCompanyTimeZone(user.tz);
  delete user.tz;
  return { ...user, off: user.off == null ? DEFAULT_SETTINGS.pagesOff : cleanFeatures(user.off) };
}

export async function createUser(name: string, email: string, passwordHash: string, forcedRole?: 'admin' | 'member' | 'viewer'): Promise<number> {
  const count = await one<{ n: number }>('SELECT COUNT(*) AS n FROM wm_users');
  const settings = await getSettings();
  // The very first account administers the site.
  const role = !count?.n ? 'admin' : forcedRole ?? settings.defaultRole;
  const [user] = await q<{ id: number }>('INSERT INTO wm_users (name, email, password_hash, color, role) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [name, email, passwordHash, PALETTE[(count?.n ?? 0) % 11], role]);
  return user.id;
}

export async function getSettings(): Promise<Settings> {
  const rows = await q<{ key: string; value: unknown }>('SELECT key, value FROM wm_settings');
  const out: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in out) (out as unknown as Record<string, unknown>)[r.key] = r.value;
  out.rules = { ...DEFAULT_SETTINGS.rules, ...(out.rules ?? {}) };
  out.handoffAccess = { ...DEFAULT_SETTINGS.handoffAccess, ...(out.handoffAccess ?? {}) };
  if (!out.statusLabels?.length) out.statusLabels = STATUS_LABELS.map((l) => ({ ...l }));
  setCompanyTimeZone(out.timeZone);
  if (!out.priorityLabels?.length) out.priorityLabels = PRIORITY_LABELS.map((l) => ({ ...l }));
  return out;
}

/** Whether a new account with this email may be created right now. Returns the reason when not. */
export async function signupBlocked(email: string): Promise<string | null> {
  const anyone = await one('SELECT 1 FROM wm_users LIMIT 1');
  if (!anyone) return null;
  const s = await getSettings();
  if (process.env.ALLOW_SIGNUP === 'false' || !s.allowSignup) return 'Sign-up is closed. Ask an admin for an account.';
  const domain = email.split('@')[1] ?? '';
  if (s.allowedDomains.length && !s.allowedDomains.includes(domain)) return `Only ${s.allowedDomains.map((d) => '@' + d).join(', ')} emails can sign up here.`;
  return null;
}

export function validPassword(p: unknown): p is string {
  return typeof p === 'string' && p.length >= 8 && p.length <= 200;
}

const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex');
const RESET_HOURS = 2;

/** Creates a one-time reset link for a user. Only the hash of the token is stored. */
export async function createResetLink(userId: number, origin: string) {
  const token = randomBytes(32).toString('base64url');
  await q(`INSERT INTO wm_password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '${RESET_HOURS} hours')`, [tokenHash(token), userId]);
  return { url: `${origin}/reset?token=${token}`, hours: RESET_HOURS };
}

/** Uses a reset token once: sets the new password and signs out every existing session. */
export async function useResetToken(token: string, password: string): Promise<number | null> {
  const row = await one<{ user_id: number }>(
    `UPDATE wm_password_resets SET used_at = NOW() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() RETURNING user_id`, [tokenHash(token)]);
  if (!row) return null;
  await q('UPDATE wm_users SET password_hash = $1 WHERE id = $2', [await hashPassword(password), row.user_id]);
  await q('DELETE FROM wm_sessions WHERE user_id = $1', [row.user_id]);
  await q('UPDATE wm_password_resets SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [row.user_id]);
  return row.user_id;
}



/** Azure Communication Services: "endpoint=https://x.communication.azure.com/;accesskey=..." */
function acsConfig(): { endpoint: string; key: string } | null {
  const cs = process.env.AZURE_COMMUNICATION_CONNECTION_STRING;
  if (!cs) return null;
  const parts = Object.fromEntries(cs.split(';').filter(Boolean).map(p => {
    const i = p.indexOf('=');
    return [p.slice(0, i).trim().toLowerCase(), p.slice(i + 1).trim()];
  }));
  if (!parts.endpoint || !parts.accesskey) return null;
  return { endpoint: parts.endpoint.replace(/\/$/, ''), key: parts.accesskey };
}

export function mailReady() {
  return Boolean(process.env.EMAIL_FROM && (acsConfig() || process.env.RESEND_API_KEY));
}

async function sendWithAzure(cfg: { endpoint: string; key: string }, to: string, subject: string, text: string) {
  const url = new URL(`${cfg.endpoint}/emails:send?api-version=2025-09-01`);
  const body = JSON.stringify({
    senderAddress: process.env.EMAIL_FROM,
    content: { subject, plainText: text },
    recipients: { to: [{ address: to }] },
    userEngagementTrackingDisabled: true,
  });
  // Signed as Azure's HMAC-SHA256 scheme describes: verb, path and query, then date;host;content hash.
  const date = new Date().toUTCString();
  const contentHash = createHash('sha256').update(body, 'utf8').digest('base64');
  const toSign = `POST\n${url.pathname}${url.search}\n${date};${url.host};${contentHash}`;
  const signature = createHmac('sha256', Buffer.from(cfg.key, 'base64')).update(toSign, 'utf8').digest('base64');
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-ms-date': date,
      'x-ms-content-sha256': contentHash,
      authorization: `HMAC-SHA256 SignedHeaders=x-ms-date;host;x-ms-content-sha256&Signature=${signature}`,
    },
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (r.status !== 202 && !r.ok) throw new MailError(r.status);
}

/** An email the provider refused, with its HTTP status (429 means slow down and try later). */
export class MailError extends Error {
  constructor(public status: number) { super(`Email provider rejected delivery (${status})`); }
}

async function deliver(to: string, subject: string, text: string) {
  const azure = acsConfig();
  if (azure) return sendWithAzure(azure, to, subject, text);
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new MailError(r.status);
}

/** Sends one email and records it in the email log admins can see. */
export async function sendMail(to: string, subject: string, text: string, log: { userId?: number | null; kind: string } = { kind: 'other' }) {
  const record = (status: string, detail = '') => q(
    'INSERT INTO wm_email_log (user_id, email, kind, subject, status, detail) VALUES ($1, $2, $3, $4, $5, $6)',
    [log.userId ?? null, to, log.kind, subject.slice(0, 200), status, detail.slice(0, 200)]).catch(() => {});
  try {
    await deliver(to, subject, text);
  } catch (e) {
    await record('failed', (e as Error).message);
    throw e;
  }
  await record('sent');
}

export function siteOrigin(_req?: Request): string | null {
  // Never build emailed links from request headers a caller controls.
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return null;
}

/** Validates a dropdown's labels: a name, a color, and for status whether it means done. */
export function cleanLabels(input: unknown, prefix: string): Label[] {
  if (!Array.isArray(input) || !input.length || input.length > 20) throw new Error('Give between 1 and 20 options');
  const seen = new Set<string>();
  return input.map((raw, i) => {
    const l = raw as Partial<Label>;
    let id = typeof l.id === 'string' && /^[a-z0-9_]{1,40}$/i.test(l.id) ? l.id : `${prefix}_${Date.now().toString(36)}${i}`;
    if (seen.has(id)) id = `${id}_${i}`;
    seen.add(id);
    const label = String(l.label ?? '').trim().slice(0, 40);
    if (!label) throw new Error('Every option needs a name');
    return { id, label, color: /^#[0-9a-f]{6}$/i.test(String(l.color)) ? String(l.color) : PALETTE[11], ...(l.done ? { done: true } : {}), ...(typeof l.blocked === 'boolean' && prefix === 's' ? { blocked: l.blocked } : {}) };
  });
}
