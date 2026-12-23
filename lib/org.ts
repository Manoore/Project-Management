// The reporting line: who reports to whom. Used for "My org" (everyone under a person) and loop checks.

type Line = { id: number; manager_id?: number | null };

/** Everyone who reports to `top`, directly or further down. Does not include `top`. */
export function reportsUnder(people: Line[], top: number): Set<number> {
  const kids = new Map<number, number[]>();
  for (const p of people) if (p.manager_id) kids.set(p.manager_id, [...(kids.get(p.manager_id) ?? []), p.id]);
  const out = new Set<number>();
  const walk = [top];
  while (walk.length) {
    for (const k of kids.get(walk.pop()!) ?? []) if (!out.has(k) && k !== top) { out.add(k); walk.push(k); }
  }
  return out;
}

/** A person and everyone under them. */
export function myOrg(people: Line[], top: number): Set<number> {
  return new Set([top, ...reportsUnder(people, top)]);
}
