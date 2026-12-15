import { createHash, randomBytes } from 'node:crypto';
import { siteOrigin } from './auth';

/**
 * Sign-in with Microsoft Entra ID (OpenID Connect, authorization code flow with PKCE).
 * Configured by environment variables, so nothing is shown until IT has made the app registration.
 */
export type SsoConfig = {
  tenant: string; clientId: string; clientSecret: string; authority: string; redirectUri: string;
  allowedGroup: string; adminGroup: string; viewerGroup: string;
};

export const SSO_COOKIE = 'loom_sso';

export function ssoConfig(): SsoConfig | null {
  const tenant = process.env.ENTRA_TENANT_ID?.trim();
  const clientId = process.env.ENTRA_CLIENT_ID?.trim();
  const clientSecret = process.env.ENTRA_CLIENT_SECRET?.trim();
  const origin = siteOrigin();
  // One organization only: a tenant id, never "common" or "organizations". Accounts are linked by
  // email, which is only safe when the company's own directory is the one vouching for it.
  if (!tenant || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenant)) return null;
  if (!clientId || !clientSecret || !origin) return null;
  return {
    tenant, clientId, clientSecret, redirectUri: `${origin}/api/auth/sso/callback`,
    // Only tests point this elsewhere.
    authority: (process.env.ENTRA_AUTHORITY?.trim() || 'https://login.microsoftonline.com').replace(/\/$/, ''),
    allowedGroup: process.env.ENTRA_ALLOWED_GROUP_ID?.trim() ?? '',
    adminGroup: process.env.ENTRA_ADMIN_GROUP_ID?.trim() ?? '',
    viewerGroup: process.env.ENTRA_VIEWER_GROUP_ID?.trim() ?? '',
  };
}

const b64url = (b: Buffer) => b.toString('base64url');

/** The values kept in a short-lived cookie between leaving for Microsoft and coming back. */
export function newSsoState() {
  const state = b64url(randomBytes(24));
  const nonce = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  return { state, nonce, verifier, challenge };
}

export function authorizeUrl(cfg: SsoConfig, s: { state: string; nonce: string; challenge: string }) {
  const u = new URL(`${cfg.authority}/${encodeURIComponent(cfg.tenant)}/oauth2/v2.0/authorize`);
  u.search = new URLSearchParams({
    client_id: cfg.clientId, response_type: 'code', redirect_uri: cfg.redirectUri, response_mode: 'query',
    scope: 'openid profile email', state: s.state, nonce: s.nonce,
    code_challenge: s.challenge, code_challenge_method: 'S256',
  }).toString();
  return u.toString();
}

export type SsoIdentity = { subject: string; email: string; name: string; groups: string[] | null };

/**
 * Trades the code for tokens and reads the ID token. The token comes straight from Microsoft's token
 * endpoint over TLS in exchange for our client secret, so its claims are checked (issuer, audience,
 * tenant, expiry, nonce) without fetching signing keys, as OpenID Connect Core 3.1.3.7 allows.
 */
export async function redeemCode(cfg: SsoConfig, code: string, verifier: string, nonce: string): Promise<SsoIdentity> {
  const r = await fetch(`${cfg.authority}/${encodeURIComponent(cfg.tenant)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: 'authorization_code',
      code, redirect_uri: cfg.redirectUri, code_verifier: verifier, scope: 'openid profile email',
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Microsoft did not accept the sign-in (${r.status})`);
  const tokens = await r.json() as { id_token?: string };
  const part = tokens.id_token?.split('.')[1];
  if (!part) throw new Error('Microsoft sent no ID token');
  const c = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
  const now = Date.now() / 1000;
  const tid = String(c.tid ?? '');
  if (c.aud !== cfg.clientId) throw new Error('That sign-in was meant for another app');
  if (c.iss !== `${cfg.authority}/${tid}/v2.0`) throw new Error('That sign-in came from an unexpected issuer');
  if (tid.toLowerCase() !== cfg.tenant.toLowerCase()) throw new Error('That account belongs to another organization');
  if (typeof c.exp !== 'number' || c.exp < now - 60) throw new Error('That sign-in has expired. Try again.');
  if (c.nonce !== nonce) throw new Error('That sign-in could not be matched to this browser. Try again.');
  const oid = String(c.oid ?? '');
  const email = String(c.email ?? c.preferred_username ?? '').trim().toLowerCase();
  if (!oid || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Microsoft did not share an email address for this account');
  // With too many groups Microsoft sends a pointer instead of the list; treat that as unknown.
  const groups = Array.isArray(c.groups) ? (c.groups as unknown[]).map(String) : null;
  return { subject: `${tid}:${oid}`, email, name: String(c.name ?? '').trim().slice(0, 80) || email, groups };
}

/** The role the groups give, or null when group mapping isn't set up. */
export function roleFromGroups(cfg: SsoConfig, groups: string[] | null): 'admin' | 'member' | 'viewer' | null {
  if (!cfg.adminGroup && !cfg.viewerGroup) return null;
  if (!groups) return null;
  if (cfg.adminGroup && groups.includes(cfg.adminGroup)) return 'admin';
  if (cfg.viewerGroup && groups.includes(cfg.viewerGroup)) return 'viewer';
  return 'member';
}
