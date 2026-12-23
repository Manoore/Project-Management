import { q } from '@/lib/db';
import { json, requireAdmin, route } from '@/lib/api';

export interface AuditRow { id: number; user_id: number | null; user_name: string; action: string; detail: string; created_at: string }

/** The latest 300 deletes, restores, role changes and removals. */
export const GET = route(async (_req, user) => {
  requireAdmin(user);
  return json(await q<AuditRow>('SELECT id, user_id, user_name, action, detail, created_at FROM wm_audit ORDER BY created_at DESC, id DESC LIMIT 300'));
});
