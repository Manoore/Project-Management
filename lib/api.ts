import { hasFeature, type Feature } from './features';
import { NextResponse, after } from 'next/server';
import { sendInstantEmails } from './notify-email';
import { requireAddress } from './access';
import { currentUser } from './auth';
import { dbTiming } from './db';
import type { User } from './types';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

type Ctx = { params: Promise<Record<string, string>> };

/** Wraps a route handler: requires a signed-in user and turns errors into JSON responses. */
export function route(fn: (req: Request, user: User, params: Record<string, string>) => Promise<Response>) {
  return (req: Request, ctx: Ctx) => {
    const timing = { n: 0, ms: 0 };
    const t0 = performance.now();
    return dbTiming.run(timing, async () => {
      let res: Response;
      try {
        const user = await currentUser();
        if (!user) res = json({ error: 'Please sign in' }, 401);
        // Viewers can look at everything but change only their own account and notifications.
        else if (user.role === 'viewer' && req.method !== 'GET' && !/^\/api\/(auth|notifications|me)\//.test(new URL(req.url).pathname + '/')) {
          res = json({ error: 'You have view-only access. Ask an admin to change your role.' }, 403);
        } else {
          await requireAddress(user, new URL(req.url).pathname);
          res = await fn(req, user, (await ctx?.params) ?? {});
          // A change may have made notifications: email them after the response is sent.
          if (req.method !== 'GET') after(() => sendInstantEmails());
        }
      } catch (e) {
        res = errorResponse(e);
      }
      try { res.headers.set('Server-Timing', `db;dur=${timing.ms.toFixed(0)};desc="${timing.n} queries", total;dur=${(performance.now() - t0).toFixed(0)}`); } catch { /* immutable headers */ }
      return res;
    });
  };
}

/** Stops people whose role doesn't include any of these features. */
export function requireFeature(user: User, ...any: Feature[]) {
  if (!hasFeature(user, ...any)) throw new HttpError(403, 'Your role doesn\'t include this. Ask an admin.');
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
  console.error(e);
  return json({ error: 'Something went wrong. Please try again.' }, 500);
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new HttpError(400, 'Invalid JSON body'); }
}

export function id(value: unknown): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'Invalid id');
  return n;
}

export function text(value: unknown, field: string, max = 255, allowEmpty = false): string {
  if (typeof value !== 'string') throw new HttpError(400, `${field} is required`);
  const v = value.trim();
  if (!allowEmpty && !v) throw new HttpError(400, `${field} is required`);
  if (v.length > max) throw new HttpError(400, `${field} is too long`);
  return v;
}

export function found<T>(row: T | null | undefined, what = 'Not found'): T {
  if (!row) throw new HttpError(404, what);
  return row;
}

export function requireAdmin(user: User) {
  if (user.role !== 'admin') throw new HttpError(403, 'Only admins can do this');
}
