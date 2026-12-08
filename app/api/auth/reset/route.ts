import { body, errorResponse, json, HttpError } from '@/lib/api';
import { createSession, useResetToken, validPassword } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const b = await body(req);
    if (typeof b.token !== 'string' || !b.token) throw new HttpError(400, 'This reset link is incomplete');
    if (!validPassword(b.password)) throw new HttpError(400, 'Password must be at least 8 characters');
    const userId = await useResetToken(b.token, b.password);
    if (!userId) throw new HttpError(400, 'This reset link has expired or was already used. Ask for a new one.');
    await createSession(userId);
    return json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
