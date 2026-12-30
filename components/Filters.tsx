'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { SHOW_GOALS } from '@/lib/features';
import { useApp } from './Shell';

/** The company-wide filters. A choice made on one page carries to the next for the rest of the visit. */
export interface Filters { region: string; location: string; department: string; goal: string }
export type FilterKey = keyof Filters;
const EMPTY: Filters = { region: '', location: '', department: '', goal: '' };
const KEY = 'loomwork.filters';
const listeners = new Set<(f: Filters) => void>();

function read(): Filters {
  if (typeof window === 'undefined') return EMPTY;
  // While goals are hidden, one picked before must not narrow a page unseen.
  try { return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(KEY) || '{}'), ...(SHOW_GOALS ? {} : { goal: '' }) }; } catch { return EMPTY; }
}

export function useFilters(): [Filters, (patch: Partial<Filters>) => void, () => void] {
  const [f, setF] = useState<Filters>(EMPTY);
  useEffect(() => {
    setF(read());
    listeners.add(setF);
    return () => { listeners.delete(setF); };
  }, []);
  const update = (patch: Partial<Filters>) => {
    const next = { ...read(), ...patch };
    // A clinic belongs to one region, so picking another region clears it.
    if (patch.region !== undefined && patch.location === undefined) next.location = '';
    sessionStorage.setItem(KEY, JSON.stringify(next));
    listeners.forEach((l) => l(next));
  };
  return [f, update, () => update(EMPTY)];
}

/** Region of each location, from Admin → Dropdown lists. */
export function useRegionOf() {
  const { locations } = useApp();
  return new Map(locations.map((l) => [l.name, l.region || 'Other']));
}

/** Does a project fit the filters? Region and clinic look at the locations the project rolls out to. */
export function projectMatches(p: { goal?: string; department?: string; locations?: string[] }, f: Filters, regionOf: Map<string, string>) {
  if (f.goal && p.goal !== f.goal) return false;
  if (f.department && (p.department || '') !== f.department) return false;
  const locs = p.locations ?? [];
  if (f.location && !locs.includes(f.location)) return false;
  if (f.region && !locs.some((l) => (regionOf.get(l) || 'Other') === f.region)) return false;
  return true;
}

/** Does a location fit the region and clinic filters? */
export function locationMatches(name: string, f: Filters, regionOf: Map<string, string>) {
  if (f.location && name !== f.location) return false;
  if (f.region && (regionOf.get(name) || 'Other') !== f.region) return false;
  return true;
}

export function filterSummary(f: Filters, show: FilterKey[]) {
  return show.map((k) => f[k]).filter(Boolean).join(' · ');
}

/** One labelled dropdown in a filter bar. */
export function FilterPick({ label, all, value, options, onChange }: {
  label: string; all: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void;
}) {
  return (
    <label className={`filter-pick ${value ? 'on' : ''}`}>
      <span>{label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

/** A row of dropdowns. `show` picks which filters make sense on the page. */
export function FilterBar({ show, filters, onChange, onClear, extraGoals = [], extraDepartments = [], extraLocations = [], onlyLocations, active: more = false, children }: {
  show: FilterKey[]; filters: Filters; onChange: (p: Partial<Filters>) => void; onClear: () => void;
  extraGoals?: string[]; extraDepartments?: string[]; extraLocations?: string[];
  /** Offer only these locations, e.g. the ones a project rolls out to. */
  onlyLocations?: string[];
  /** The page's own dropdowns, shown first, and whether one of them is picked. */
  children?: ReactNode; active?: boolean;
}) {
  const { goals, departments, locations } = useApp();
  const regionOf = new Map(locations.map((l) => [l.name, l.region || 'Other']));
  const allLocs = onlyLocations ?? [...new Set([...locations.map((l) => l.name), ...extraLocations])];
  const regions = [...new Set(allLocs.map((l) => regionOf.get(l) || 'Other'))].sort();
  const clinics = allLocs.filter((l) => !filters.region || (regionOf.get(l) || 'Other') === filters.region).sort();
  const goalList = [...new Set([...goals, ...extraGoals])].filter(Boolean);
  // The company's list; what the page holds is only offered while that list is empty.
  const deptList = [...new Set(departments.length ? departments : extraDepartments)].filter(Boolean);
  const active = more || show.some((k) => filters[k]);

  const pick = (k: FilterKey, label: string, all: string, options: string[]) => (
    <FilterPick label={label} all={all} value={filters[k]} onChange={(v) => onChange({ [k]: v })}
      options={(filters[k] && !options.includes(filters[k]) ? [filters[k], ...options] : options).map((o) => ({ value: o, label: o }))} />
  );

  return (
    <div className="filter-bar no-print" role="group" aria-label="Filters">
      {children}
      {SHOW_GOALS && show.includes('goal') && pick('goal', 'Goal', 'All goals', goalList)}
      {show.includes('department') && pick('department', 'Department', 'All departments', deptList)}
      {show.includes('region') && pick('region', 'Region', 'All regions', regions)}
      {show.includes('location') && pick('location', 'Clinic', 'All clinics', clinics)}
      {active && <button className="link-btn" onClick={onClear}>Clear filters</button>}
    </div>
  );
}
