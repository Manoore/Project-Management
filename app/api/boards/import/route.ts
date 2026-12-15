import { q, tx } from '@/lib/db';
import { body, json, route, HttpError } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { createFromPlan, planImport, type Cell, type Person } from '@/lib/import';
import { refreshAutoMeasures } from '@/lib/scorecards';

/**
 * Creates a project from the one-tab project sheet. The browser sends the sheet's rows.
 * With preview: true nothing is written; the answer says what would be created and what would be left out.
 */
export const POST = route(async (req, user) => {
  const b = await body(req);
  if (!Array.isArray(b.rows) || b.rows.length > 5000) throw new HttpError(400, 'Pick a project sheet to import');
  const rows: Cell[][] = (b.rows as unknown[]).map((r) => (Array.isArray(r) ? r.slice(0, 300).map((c) =>
    c === null || typeof c === 'number' || typeof c === 'boolean' ? c : String(c).slice(0, 4000)) : []));
  const [settings, people, workspaces] = await Promise.all([
    getSettings(),
    q<Person>('SELECT id, name, COALESCE(department, \'\') AS department FROM wm_users ORDER BY id'),
    q<{ id: number; name: string }>('SELECT id, name FROM wm_workspaces ORDER BY position, id'),
  ]);
  const plan = planImport(rows, people, settings, workspaces);
  if (b.preview !== true && plan.errors.length) throw new HttpError(400, plan.errors[0]);
  if (b.preview === true) {
    return json({ summary: plan.summary, warnings: plan.warnings, errors: plan.errors, workspace_id: plan.workspaceId, department: plan.project.department });
  }
  const workspaceId = Number(b.workspace_id);
  if (!workspaces.some((w) => w.id === workspaceId)) throw new HttpError(400, 'Pick the department the project goes in');
  const id = await tx((c) => createFromPlan(c, plan, workspaceId, user, settings));
  await refreshAutoMeasures(id);
  return json({ id }, 201);
});
