import { one } from './db';

// Shared evaluation logins from the previous app, published in its README. Never carried over.
const DEMO_EMAILS = ['admin@pmp.com', 'manager@pmp.com', 'employee@pmp.com'];

export interface LegacyAccount { name: string; password_hash: string; role?: string | null }

/**
 * Looks up an email/password account from the previous app (PeopleFlow) in the same database.
 * Returns null when there is none, when it was a shared demo login or a deactivated person,
 * or when the old tables are absent. The employee row is read as JSON so missing columns don't break it.
 */
export async function findLegacyAccount(email: string): Promise<LegacyAccount | null> {
  if (DEMO_EMAILS.includes(email)) return null;
  // An admin removed this person: the old login must not bring them back.
  if (await one('SELECT 1 FROM wm_revoked_emails WHERE email = $1', [email])) return null;
  let row: { employee_name: string; password_hash: string; emp: Record<string, unknown> | null } | null;
  try {
    row = await one(
      `SELECT pa.employee_name, pa.password_hash, to_jsonb(e) AS emp
       FROM password_accounts pa LEFT JOIN employees e ON e.name = pa.employee_name
       WHERE LOWER(pa.email) = $1 LIMIT 1`, [email]);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === '42P01' || code === '42703') return null; // the previous app's tables aren't here
    throw e;
  }
  if (!row || row.emp?.active === false) return null;
  const display = typeof row.emp?.display_name === 'string' && row.emp.display_name.trim() ? row.emp.display_name : row.employee_name;
  return { name: String(display), password_hash: row.password_hash, role: (row.emp?.access_role as string | undefined) ?? null };
}

/** Maps the previous app's access role onto this app's roles. */
export function legacyRole(role?: string | null): 'admin' | 'member' | 'viewer' | undefined {
  if (role === 'admin') return 'admin';
  if (role === 'viewer') return 'viewer';
  return undefined;
}
