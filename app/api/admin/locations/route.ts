import { tx } from '@/lib/db';
import { body, json, requireAdmin, route, text, HttpError } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { resyncScopes } from '@/lib/scope';
import type { Location } from '@/lib/types';

/**
 * Renames a clinic or a region everywhere: the Admin list, each project's picked clinics and regions,
 * tasks tracked at only some clinics or regions, rollout check marks and monthly scores. Then re-applies every project's scope.
 */
export const POST = route(async (req, user) => {
  requireAdmin(user);
  const b = await body<{ kind?: string; from?: string; to?: string }>(req);
  const from = text(b.from, 'Current name', 80);
  const to = text(b.to, 'New name', b.kind === 'region' ? 60 : 80);
  if (b.kind !== 'clinic' && b.kind !== 'region') throw new HttpError(400, 'Choose a clinic or a region');
  const s = await getSettings();
  let locations: Location[];
  // The renamed region keeps its manager; returned so the page shows exactly what was saved.
  let regionManagers = s.regionManagers ?? {};
  if (b.kind === 'clinic') {
    if (!s.locations.some((l) => l.name === from)) throw new HttpError(404, 'Clinic not found');
    if (from !== to && s.locations.some((l) => l.name === to)) throw new HttpError(409, 'A clinic with that name already exists');
    locations = s.locations.map((l) => (l.name === from ? { ...l, name: to } : l));
  } else {
    if (!s.locations.some((l) => (l.region || 'Other') === from)) throw new HttpError(404, 'Region not found');
    locations = s.locations.map((l) => ((l.region || 'Other') === from ? { ...l, region: to } : l));
  }
  await tx(async (c) => {
    await c.query("INSERT INTO wm_settings (key, value) VALUES ('locations', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(locations)]);
    const key = b.kind === 'clinic' ? 'locations' : 'regions';
    // Swap the name inside each project's list, keeping its order.
    await c.query(
      `UPDATE wm_boards SET overview = jsonb_set(overview, $1::text[],
         (SELECT COALESCE(jsonb_agg(CASE WHEN v = to_jsonb($2::text) THEN to_jsonb($3::text) ELSE v END), '[]'::jsonb)
          FROM jsonb_array_elements(overview->$4) v))
       WHERE overview->$4 ? $2`, [`{${key}}`, from, to, key]);
    // Tasks tracked at only some clinics or regions name them too.
    await c.query(
      `UPDATE wm_items SET clinic_scope = jsonb_set(clinic_scope, $1::text[],
         (SELECT COALESCE(jsonb_agg(CASE WHEN v = to_jsonb($2::text) THEN to_jsonb($3::text) ELSE v END), '[]'::jsonb)
          FROM jsonb_array_elements(clinic_scope->$4) v))
       WHERE clinic_scope->$4 ? $2`, [`{${key}}`, from, to, key]);
    // Owners and dates left from a clinic or region that once had the new name would clash with the renamed ones.
    await c.query('DELETE FROM wm_rollout_plan WHERE place = $1 AND kind = $2', [to, b.kind === 'clinic' ? 'clinic' : 'region']);
    await c.query('UPDATE wm_rollout_plan SET place = $2 WHERE place = $1 AND kind = $3', [from, to, b.kind === 'clinic' ? 'clinic' : 'region']);
    if (b.kind === 'clinic') {
      await c.query('UPDATE wm_rollout SET location = $2 WHERE location = $1', [from, to]);
      await c.query('UPDATE wm_scores SET location = $2 WHERE location = $1', [from, to]);
    }
    if (b.kind === 'region' && regionManagers[from] !== undefined) {
      const { [from]: id, ...rest } = regionManagers;
      regionManagers = { ...rest, [to]: id };
      await c.query("INSERT INTO wm_settings (key, value) VALUES ('regionManagers', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(regionManagers)]);
    }
    await resyncScopes(locations, c);
  });
  return json({ locations, regionManagers });
});
