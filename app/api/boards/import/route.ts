import { q, tx } from '@/lib/db';
import { body, json, route, HttpError } from '@/lib/api';
import { listedDepartment } from '@/lib/board-logic';
import { getSettings } from '@/lib/auth';
import { createFromPlan, parseSheet, planImport, type Cell, type Person } from '@/lib/import';
import { refreshAutoMeasures } from '@/lib/scorecards';

const MAX_SHEETS = 30;

type InSheet = { name: string; rows: Cell[][]; workspace_id?: unknown };

function cleanRows(raw: unknown): Cell[][] {
  if (!Array.isArray(raw) || raw.length > 5000) throw new HttpError(400, 'Pick a project sheet to import');
  return raw.map((r) => (Array.isArray(r) ? r.slice(0, 300).map((c) =>
    c === null || typeof c === 'number' || typeof c === 'boolean' ? c : String(c).slice(0, 4000)) : []));
}

/**
 * Creates projects from an Excel workbook: one project per tab that holds a project sheet.
 * The browser sends each tab's rows (or, from older pages, one tab as rows).
 * With preview: true nothing is written; the answer says, per tab, what would be created and what left out.
 * Otherwise every tab sent is created in one go, or none if any of them has an error.
 */
export const POST = route(async (req, user) => {
  const b = await body(req);
  const input: InSheet[] = Array.isArray(b.sheets)
    ? (b.sheets as { name?: unknown; rows?: unknown; workspace_id?: unknown }[]).map((s) => ({ name: String(s?.name ?? '').slice(0, 100), rows: cleanRows(s?.rows), workspace_id: s?.workspace_id }))
    : [{ name: 'Project', rows: cleanRows(b.rows), workspace_id: b.workspace_id }];
  if (!input.length) throw new HttpError(400, 'Pick a project sheet to import');
  if (input.length > MAX_SHEETS) throw new HttpError(400, `A workbook can hold up to ${MAX_SHEETS} projects. Split it into smaller files.`);
  const [settings, people, workspaces] = await Promise.all([
    getSettings(),
    q<Person>('SELECT id, name, COALESCE(department, \'\') AS department FROM wm_users ORDER BY id'),
    q<{ id: number; name: string }>('SELECT id, name FROM wm_workspaces ORDER BY position, id'),
  ]);
  // A tab with neither a project name nor tasks (a lists or notes tab) isn't a project.
  const isProject = (rows: Cell[][]) => { const { project } = parseSheet(rows); return Boolean(project.name || project.tasks.length); };
  const sheets = input.length === 1 ? input : input.filter((s) => isProject(s.rows));
  const skipped = input.filter((s) => !sheets.includes(s)).map((s) => s.name);
  if (!sheets.length) throw new HttpError(400, 'No tab in this workbook has a project on it. Fill in "Project name" and the tasks, as in the sample.');
  const plans = sheets.map((s) => ({ sheet: s, plan: planImport(s.rows, people, settings, workspaces) }));
  const names = plans.map((p) => p.plan.project.name.trim().toLowerCase());
  plans.forEach((p, i) => {
    if (p.plan.project.name && names.indexOf(names[i]) !== i) p.plan.warnings.push(`Another tab also creates a project called "${p.plan.project.name}"`);
  });

  if (user.limited) for (const { plan } of plans) {
    const mine = !!user.department && plan.project.department.trim().toLowerCase() === user.department.trim().toLowerCase();
    if (!mine && plan.overview.owner_id !== user.id) plan.warnings.push(`This project ${plan.project.department ? `belongs to ${plan.project.department}` : 'has no department'}, so you may not be able to open it once it is imported`);
  }

  if (b.preview === true) {
    return json({
      projects: plans.map(({ sheet, plan }) => ({ sheet: sheet.name, summary: plan.summary, warnings: plan.warnings, errors: plan.errors, workspace_id: plan.workspaceId, department: plan.project.department })),
      skipped,
      // Kept for pages that still expect one project.
      ...(plans.length === 1 ? { summary: plans[0].plan.summary, warnings: plans[0].plan.warnings, errors: plans[0].plan.errors, workspace_id: plans[0].plan.workspaceId, department: plans[0].plan.project.department } : {}),
    });
  }
  const bad = plans.find((p) => p.plan.errors.length);
  if (bad) throw new HttpError(400, plans.length > 1 ? `Tab "${bad.sheet.name}": ${bad.plan.errors[0]}` : bad.plan.errors[0]);
  const targets = plans.map(({ sheet, plan }) => {
    const ws = Number(sheet.workspace_id ?? plan.workspaceId);
    if (!workspaces.some((w) => w.id === ws)) throw new HttpError(400, plans.length > 1 ? `Pick the department for "${plan.project.name}"` : 'Pick the department the project goes in');
    return { plan, ws };
  });
  const ids = await tx(async (c) => {
    const out: number[] = [];
    for (const t of targets) {
      // The department picked in the dialog wins over the one written on the sheet, so the Overview and the sidebar agree.
      t.plan.overview.department = (await listedDepartment(c, t.ws)) || t.plan.overview.department;
      out.push(await createFromPlan(c, t.plan, t.ws, user, settings));
    }
    return out;
  });
  for (const id of ids) await refreshAutoMeasures(id);
  return json({ id: ids[0], ids }, 201);
});
