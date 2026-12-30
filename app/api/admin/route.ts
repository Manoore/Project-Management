import { q } from '@/lib/db';
import { json, requireAdmin, route } from '@/lib/api';
import { getSettings, mailReady } from '@/lib/auth';
import type { Automation } from '@/lib/types';

export const GET = route(async (_req, user) => {
  requireAdmin(user);
  const [settings, users, workspaces, automations, roles, unplaced] = await Promise.all([
    getSettings(),
    q(`SELECT u.id, u.name, u.email, u.color, u.role, u.custom_role_id, u.manager_id, u.department, u.created_at,
              (SELECT MAX(s.expires_at) - INTERVAL '30 days' FROM wm_sessions s WHERE s.user_id = u.id) AS last_sign_in
       FROM wm_users u ORDER BY u.id`),
    q(`SELECT w.id, w.name, w.color, (SELECT COUNT(*) FROM wm_boards b WHERE b.workspace_id = w.id) AS boards,
              (SELECT COUNT(*) FROM wm_items i JOIN wm_boards b ON b.id = i.board_id WHERE b.workspace_id = w.id) AS items
       FROM wm_workspaces w ORDER BY w.position, w.id`),
    q<Automation & { board_name: string; columns: unknown; groups: unknown }>(
      `SELECT a.id, a.board_id, a.trigger, a.action, a.enabled, a.runs, b.name AS board_name, b.columns,
              (SELECT json_agg(json_build_object('id', g.id, 'title', g.title)) FROM wm_groups g WHERE g.board_id = b.id) AS groups
       FROM wm_automations a JOIN wm_boards b ON b.id = a.board_id ORDER BY b.name, a.id`),
    q(`SELECT r.id, r.name, r.base, r.features, (SELECT COUNT(*)::int FROM wm_users u WHERE u.custom_role_id = r.id) AS people FROM wm_roles r ORDER BY r.name`),
    q<{ id: number; name: string }>("SELECT id, name FROM wm_boards WHERE btrim(COALESCE(overview->>'department', '')) = '' ORDER BY name"),
  ]);
  return json({ settings, users, workspaces, automations, roles, unplaced, mail: mailReady(), signupEnvLocked: process.env.ALLOW_SIGNUP === 'false' });
});
