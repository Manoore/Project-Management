import { q } from '@/lib/db';
import { json, requireAdmin, route } from '@/lib/api';

/** The latest emails PlanAscend sent or tried to send, newest first. */
export const GET = route(async (_req, user) => {
  requireAdmin(user);
  const rows = await q<{ id: number; email: string; name: string | null; kind: string; subject: string; status: string; detail: string; created_at: string }>(
    `SELECT l.id, l.email, u.name, l.kind, l.subject, l.status, l.detail, l.created_at
     FROM wm_email_log l LEFT JOIN wm_users u ON u.id = l.user_id ORDER BY l.created_at DESC, l.id DESC LIMIT 200`);
  return json(rows);
});
