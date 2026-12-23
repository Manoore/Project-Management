import type { ClinicScope, Item } from './types';

/**
 * Clinic tasks: which tasks a clinic must do, and at which clinics.
 * When no task in the project is marked "Track at each clinic", every task counts at every clinic.
 * A subtask follows its parent's setting.
 */
export function clinicTaskRules(items: Item[], regionOf: Map<string, string>) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const anyMarked = items.some((i) => i.per_clinic);
  const owner = (i: Item): Item | null => (i.per_clinic ? i : i.parent_id && byId.get(i.parent_id)?.per_clinic ? byId.get(i.parent_id)! : null);
  const isClinicTask = (i: Item) => !anyMarked || !!owner(i);
  const appliesAt = (i: Item, clinic: string) => {
    if (!anyMarked) return true;
    const o = owner(i);
    if (!o) return false;
    const sc: ClinicScope | null | undefined = o.clinic_scope;
    if (!sc || (!sc.regions.length && !sc.locations.length)) return true;
    return sc.locations.includes(clinic) || sc.regions.includes(regionOf.get(clinic) || 'Other');
  };
  /** Whether clinic leads mark this task done (with regional managers confirming), not regional managers. */
  const byLead = (i: Item) => owner(i)?.clinic_marker === 'lead';
  return { anyMarked, isClinicTask, appliesAt, byLead };
}
