import { one } from '@/lib/db';
import { body, errorResponse, json, HttpError } from '@/lib/api';
import { createResetLink, createUser, mailReady, sendMail, siteOrigin } from '@/lib/auth';
import { findLegacyAccount, legacyRole } from '@/lib/legacy';

export async function POST(req: Request) {
  try {
    const origin = siteOrigin(req);
    if (!mailReady() || !origin) throw new HttpError(503, "Password emails aren't set up on this site yet. Ask an admin for a reset link.");
    const b = await body(req);
    const email = String(b.email ?? '').trim().toLowerCase();
    let user = await one<{ id: number }>('SELECT id FROM wm_users WHERE email = $1', [email]);
    if (!user) {
      const legacy = await findLegacyAccount(email);
      if (legacy) user = { id: await createUser(legacy.name.slice(0, 80) || email, email, legacy.password_hash, legacyRole(legacy.role)) };
    }
    if (user) {
      const recent = await one('SELECT 1 FROM wm_password_resets WHERE user_id = $1 AND expires_at > NOW() + INTERVAL \'110 minutes\'', [user.id]);
      if (!recent) {
        const link = await createResetLink(user.id, origin);
        await sendMail(email, 'Reset your PlanAscend password',
          `Someone asked to reset the password for this email.\n\nSet a new password here (the link works once and expires in ${link.hours} hours):\n${link.url}\n\nIf this wasn't you, you can ignore this email.`, { userId: user.id, kind: 'password reset' });
      }
    }
    // Same answer whether or not the email has an account.
    return json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
