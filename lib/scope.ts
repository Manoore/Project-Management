// Project scope: company-wide and region-wide projects take their clinics from the Admin locations list,
// so adding, moving or removing a clinic there updates every such project.
import type { PoolClient } from 'pg';
import { q } from './db';
import type { Location, Overview } from './types';

const regionOf = (l: Location) => l.region || 'Other';

/** The clinics a project reaches, worked out from its scope. Picked clinics keep their own list. */
export function scopedLocations(ov: Pick<Overview, 'scope' | 'regions' | 'locations'>, all: Location[]): string[] {
  if (ov.scope === 'company') return all.map((l) => l.name);
  if (ov.scope === 'region') return all.filter((l) => ov.regions.includes(regionOf(l))).map((l) => l.name);
  const known = new Set(all.map((l) => l.name));
  return ov.locations.filter((n) => known.has(n));
}

/** Re-applies every project's scope after the locations list changed. Runs inside `c` when given. */
export async function resyncScopes(all: Location[], c?: PoolClient) {
  const run = async <T,>(sql: string, params: unknown[] = []) => (c ? (await c.query(sql, params)).rows as T[] : q<T>(sql, params));
  const boards = await run<{ id: number; overview: Overview | null }>('SELECT id, overview FROM wm_boards');
  for (const b of boards) {
    const ov = b.overview;
    if (!ov) continue;
    const next = scopedLocations({ scope: ov.scope ?? '', regions: ov.regions ?? [], locations: ov.locations ?? [] }, all);
    if (JSON.stringify(next) !== JSON.stringify(ov.locations ?? [])) {
      await run("UPDATE wm_boards SET overview = jsonb_set(overview, '{locations}', $1::jsonb) WHERE id = $2", [JSON.stringify(next), b.id]);
    }
  }
}
