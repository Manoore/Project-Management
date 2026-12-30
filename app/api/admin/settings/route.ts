import { q, tx } from '@/lib/db';
import { body, json, requireAdmin, route, HttpError } from '@/lib/api';
import { cleanLabels, getSettings } from '@/lib/auth';
import { cleanHandoffAccess } from '@/lib/handoff-access';
import { audit } from '@/lib/trash';
import { fileProjects } from '@/lib/file-projects';
import { resyncScopes } from '@/lib/scope';
import { cleanFeatures } from '@/lib/features';
import { validTimeZone } from '@/lib/health';
import type { Location } from '@/lib/types';

export const PATCH = route(async (req, user) => {
  requireAdmin(user);
  const b = await body(req);
  const patch: Record<string, unknown> = {};
  if (b.orgName !== undefined) patch.orgName = String(b.orgName).trim().slice(0, 60);
  if (b.emailDefault !== undefined) {
    if (!['instant', 'daily', 'off'].includes(String(b.emailDefault))) throw new HttpError(400, 'Choose right away, daily or off');
    patch.emailDefault = b.emailDefault;
  }
  if (b.allowSignup !== undefined) patch.allowSignup = b.allowSignup === true;
  if (b.defaultRole !== undefined) {
    if (b.defaultRole !== 'member' && b.defaultRole !== 'viewer') throw new HttpError(400, 'Invalid role');
    patch.defaultRole = b.defaultRole;
  }
  if (b.allowedDomains !== undefined) {
    if (!Array.isArray(b.allowedDomains)) throw new HttpError(400, 'Invalid domains');
    const domains = b.allowedDomains.map((d: unknown) => String(d).trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
    if (domains.some((d: string) => !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d))) throw new HttpError(400, 'Enter domains like example.com');
    patch.allowedDomains = [...new Set(domains)].slice(0, 20);
  }
  for (const key of ['goals', 'departments'] as const) {
    if (b[key] === undefined) continue;
    if (!Array.isArray(b[key])) throw new HttpError(400, 'Invalid list');
    patch[key] = [...new Set((b[key] as unknown[]).map((v) => String(v).trim().slice(0, 80)).filter(Boolean))].slice(0, 30);
  }
  for (const [key, prefix] of [['statusLabels', 's'], ['priorityLabels', 'p']] as const) {
    if (b[key] === undefined) continue;
    try { patch[key] = cleanLabels(b[key], prefix); } catch (e) { throw new HttpError(400, (e as Error).message); }
    if (key === 'statusLabels' && !(patch[key] as { done?: boolean }[]).some((l) => l.done)) throw new HttpError(400, 'Mark at least one status as meaning done');
  }
  if (b.locations !== undefined) {
    if (!Array.isArray(b.locations)) throw new HttpError(400, 'Invalid locations');
    const seen = new Set<string>();
    patch.locations = (b.locations as { name?: unknown; region?: unknown; lead_id?: unknown }[]).map((l) => ({
      name: String(l?.name ?? '').trim().slice(0, 80), region: String(l?.region ?? '').trim().slice(0, 60),
      lead_id: Number.isInteger(l?.lead_id) && (l.lead_id as number) > 0 ? l.lead_id as number : null,
    })).filter((l) => l.name && !seen.has(l.name) && seen.add(l.name)).slice(0, 200);
  }
  if (b.regionManagers !== undefined) {
    const m = b.regionManagers;
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw new HttpError(400, 'Invalid regional managers');
    patch.regionManagers = Object.fromEntries(Object.entries(m as Record<string, unknown>)
      .map(([r, id]) => [r.trim().slice(0, 60), id] as const)
      .filter(([r, id]) => r && Number.isInteger(id) && (id as number) > 0).slice(0, 100));
  }
  if (b.timeZone !== undefined) {
    if (b.timeZone !== '' && !validTimeZone(b.timeZone)) throw new HttpError(400, 'Pick a time zone from the list');
    patch.timeZone = b.timeZone;
  }
  if (b.limitByDepartment !== undefined) patch.limitByDepartment = b.limitByDepartment === true;
  if (b.pagesOff !== undefined) patch.pagesOff = cleanFeatures(b.pagesOff);
  if (b.handoffAccess !== undefined) patch.handoffAccess = cleanHandoffAccess(b.handoffAccess, (await getSettings()).handoffAccess);
  if (b.rules !== undefined) {
    const r = (b.rules ?? {}) as Record<string, unknown>;
    const cur = (await getSettings()).rules;
    const days = (v: unknown, d: number) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 60 ? (v as number) : d);
    patch.rules = {
      handoffTasks: typeof r.handoffTasks === 'boolean' ? r.handoffTasks : cur.handoffTasks,
      confirmDays: days(r.confirmDays, cur.confirmDays),
      stuckAlerts: typeof r.stuckAlerts === 'boolean' ? r.stuckAlerts : cur.stuckAlerts,
      stuckDays: days(r.stuckDays, cur.stuckDays),
      overdueAlerts: typeof r.overdueAlerts === 'boolean' ? r.overdueAlerts : cur.overdueAlerts,
      overdueDays: days(r.overdueDays, cur.overdueDays),
    };
  }
  if (patch.limitByDepartment !== undefined) await audit(null, user, 'changed access', `limit projects by department: ${patch.limitByDepartment ? 'on' : 'off'}`);
  for (const [k, v] of Object.entries(patch)) {
    await q('INSERT INTO wm_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [k, JSON.stringify(v)]);
  }
  // A project waiting for its department to be on the list moves there now.
  if (patch.departments) await tx(fileProjects);
  // Company-wide and region-wide projects follow the locations list, so re-apply their scope.
  if (patch.locations) await resyncScopes(patch.locations as Location[]);
  return json(await getSettings());
});
