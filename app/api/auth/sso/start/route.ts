import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SSO_COOKIE, authorizeUrl, newSsoState, ssoConfig } from '@/lib/sso';

export const dynamic = 'force-dynamic';

/** Sends the browser to Microsoft to sign in. */
export async function GET() {
  const cfg = ssoConfig();
  if (!cfg) return NextResponse.redirect(new URL('/signin?sso=off', process.env.APP_URL || 'http://localhost'));
  const s = newSsoState();
  (await cookies()).set(SSO_COOKIE, JSON.stringify({ state: s.state, nonce: s.nonce, verifier: s.verifier }), {
    httpOnly: true, sameSite: 'lax', path: '/api/auth/sso', maxAge: 600,
    secure: process.env.NODE_ENV === 'production' && !process.env.LOOM_INSECURE_COOKIES,
  });
  return NextResponse.redirect(authorizeUrl(cfg, s));
}
