import type { Item, PlacePlan, PlanPlace } from './types';

/** What a change sets: a field left out stays as it is, and null clears it. */
export interface PlanPatch { owner_id?: number | null; due?: string | null }

const keyOf = (itemId: number, kind: PlanPlace['kind'], place: string) => `${itemId}|${kind}|${place}`;

/**
 * Who does a clinic task at each place, and by when.
 * A clinic's own setting wins over its region's, and a subtask with neither follows its main task.
 * A subtask with its own due date keeps it over its main task's regional dates.
 */
export function placePlans(plans: PlacePlan[], items: Pick<Item, 'id' | 'parent_id'>[], regionOf: Map<string, string>) {
  const set = new Map(plans.map((p) => [keyOf(p.item_id, p.kind, p.place), p]));
  const parentOf = new Map(items.map((i) => [i.id, i.parent_id ?? null]));
  const own = (itemId: number, kind: PlanPlace['kind'], place: string) => set.get(keyOf(itemId, kind, place));
  const resolve = (itemId: number, at: PlanPlace, taskDue: string | null, inherited = false) => {
    const region = at.kind === 'region' ? at.place : regionOf.get(at.place) || 'Other';
    const levels = (id: number) => [at.kind === 'clinic' ? own(id, 'clinic', at.place) : undefined, own(id, 'region', region)];
    const mine = levels(itemId);
    // What this place would follow if it had no setting of its own.
    if (inherited) mine[at.kind === 'clinic' ? 0 : 1] = undefined;
    const parent = parentOf.get(itemId);
    const above = parent ? levels(parent) : [];
    return {
      owner: [...mine, ...above].find((p) => p?.owner_id)?.owner_id ?? null,
      due: mine.find((p) => p?.due)?.due ?? taskDue ?? above.find((p) => p?.due)?.due ?? null,
    };
  };
  return { own, resolve };
}

/** The list after setting an owner or due date on these tasks at these places. Rows left with neither are dropped. */
export function mergePlans(plans: PlacePlan[], itemIds: number[], places: PlanPlace[], patch: PlanPatch): PlacePlan[] {
  const next = new Map(plans.map((p) => [keyOf(p.item_id, p.kind, p.place), p]));
  for (const item_id of itemIds) for (const { kind, place } of places) {
    const k = keyOf(item_id, kind, place);
    const row = { ...(next.get(k) ?? { item_id, kind, place, owner_id: null, due: null }), ...patch };
    if (row.owner_id || row.due) next.set(k, row); else next.delete(k);
  }
  return [...next.values()];
}
