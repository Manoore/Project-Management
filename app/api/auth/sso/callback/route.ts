import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { one, q } from '@/lib/db';
import { createSession, createUser, siteOrigin } from '@/lib/auth';
import { seedIfEmpty } from '@/lib/board-logic';
import { SSO_COOKIE, redeemCode, roleFromGroups, ssoConfig } from '@/lib/sso';

export const dynamic = 'force-dynamic';

/** Microsoft sends the browser back here with a one-time code. */
export async function GET(req: Request) {
  const origin = siteOrigin() ?? new URL(req.url).origin;
  const fail = (message: string) => NextResponse.redirect(`${origin}/signin?error=${encodeURIComponent(message)}`);
  const cfg = ssoConfig();
  if (!cfg) return fail('Microsoft sign-in is not set up on this site.');
  const jar = await cookies();
  const raw = jar.get(SSO_COOKIE)?.value;
  jar.delete({ name: SSO_COOKIE, path: '/api/auth/sso' });
  const url = new URL(req.url);
  if (url.searchParams.get('error')) {
    return fail(url.searchParams.get('error') === 'access_denied' ? 'Sign-in was cancelled.' : 'Microsoft could not sign you in. Ask IT whether you have access to PlanAscend.');
  }
  let saved: { state?: string; nonce?: string; verifier?: string } = {};
  try { saved = JSON.parse(raw ?? '{}'); } catch { /* treated as missing */ }
  const code = url.searchParams.get('code');
  if (!code || !saved.state || !saved.nonce || !saved.verifier || url.searchParams.get('state') !== saved.state) {
    return fail('That sign-in link expired or was opened in another browser. Try again.');
  }
  try {
    const who = await redeemCode(cfg, code, saved.verifier, saved.nonce);
    if (cfg.allowedGroup && !(who.groups ?? []).includes(cfg.allowedGroup)) {
      return fail('Your Microsoft account is not in the group allowed to use PlanAscend. Ask IT for access.');
    }
    if (await one('SELECT 1 FROM wm_revoked_emails WHERE email = $1', [who.email])) {
      return fail('This account was removed by an admin. Ask them to invite you again.');
    }
    const role = roleFromGroups(cfg, who.groups);
    // Find the person by their Microsoft account, else link an existing account with the same email.
    let user = await one<{ id: number; role: string }>('SELECT id, role FROM wm_users WHERE sso_subject = $1', [who.subject]);
    if (!user) {
      user = await one<{ id: number; role: string }>('SELECT id, role FROM wm_users WHERE lower(email) = $1 AND sso_subject IS NULL', [who.email]);
      if (user) await q('UPDATE wm_users SET sso_subject = $1 WHERE id = $2', [who.subject, user.id]);
    }
    if (!user) {
      // No password: this account signs in through Microsoft (and can set one with Forgot password).
      const id = await createUser(who.name, who.email, `sso:${who.subject}`, role ?? undefined);
      await q('UPDATE wm_users SET sso_subject = $1 WHERE id = $2', [who.subject, id]);
      await seedIfEmpty(id);
      user = { id, role: role ?? '' };
    } else if (role && user.role !== role) {
      // With group mapping on, Microsoft groups decide the role at every sign-in.
      await q('UPDATE wm_users SET role = $1 WHERE id = $2', [role, user.id]);
    }
    await createSession(user.id);
    return NextResponse.redirect(`${origin}/`);
  } catch (e) {
    return fail((e as Error).message);
  }
}
