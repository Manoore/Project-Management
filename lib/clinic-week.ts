import { q } from './db';
import { getSettings } from './auth';
import { clinicTaskRules } from './clinic-task';
import { dueDate, todayISO } from './health';
import type { Board, Item, RolloutState } from './types';

/** One clinic step waiting on this person: to mark done, or to confirm after a clinic lead marked it. */
export interface ClinicStep { item_id: number; name: string; phase: string; due: string | null; late: boolean; action: 'mark' | 'confirm' }
export interface ClinicBlock { name: string; region: string; done: number; total: number; steps: ClinicStep[] }
export interface ClinicProject { board_id: number; board_name: string; role: string; clinics: ClinicBlock[]; open: number; late: number }

/** The clinics each of these tasks is for, by task id. Tasks that are not clinic tasks are left out. */
export async function clinicsOfTasks(tasks: Pick<Item, 'id' | 'board_id'>[]): Promise<Map<number, string[]>> {
  const out = new Map<number, string[]>();
  if (!tasks.length) return out;
  const ids = [...new Set(tasks.map((t) => t.board_id))];
  const [s, boards, items] = await Promise.all([
    getSettings(),
    q<Pick<Board, 'id' | 'overview'>>(
      `SELECT id, overview FROM wm_boards WHERE id = ANY($1) AND jsonb_array_length(COALESCE(overview->'locations', '[]'::jsonb)) > 0`, [ids]),
    // The rules only need the tasks asked about and the ones marked "Track at each clinic".
    q<Item>('SELECT id, board_id, parent_id, per_clinic, clinic_scope FROM wm_items WHERE board_id = ANY($1) AND (per_clinic OR id = ANY($2))', [ids, tasks.map((t) => t.id)]),
  ]);
  const regionOf = new Map(s.locations.map((l) => [l.name, l.region || 'Other']));
  const wanted = new Set(tasks.map((t) => t.id));
  for (const b of boards) {
    const list = items.filter((i) => i.board_id === b.id);
    const rules = clinicTaskRules(list, regionOf);
    for (const i of list) {
      if (!wanted.has(i.id)) continue;
      const at = ((b.overview.locations ?? []) as string[]).filter((c) => rules.appliesAt(i, c));
      if (at.length) out.set(i.id, at);
    }
  }
  return out;
}

const FOLLOW_UP = /^(Confirm|Training): /;

/**
 * A regional manager's or clinic lead's clinic work, one block per project, grouped by clinic.
 * Only projects with tasks marked "Track at each clinic" count, so corporate tasks never land here.
 */
export async function clinicWeek(userId: number): Promise<ClinicProject[]> {
  return (await clinicWeeks([userId])).get(userId) ?? [];
}

/** The same for several people at once, reading the projects a single time. People with no clinics are left out. */
export async function clinicWeeks(userIds: number[]): Promise<Map<number, ClinicProject[]>> {
  const s = await getSettings();
  const runs = new Set([...Object.values(s.regionManagers ?? {}), ...s.locations.map((l) => l.lead_id)]);
  const people = userIds.filter((u) => runs.has(u));
  if (!people.length) return new Map();
  const regionOf = new Map(s.locations.map((l) => [l.name, l.region || 'Other']));
  const leadOf = new Map(s.locations.map((l) => [l.name, l.lead_id ?? null]));
  const boards = await q<Pick<Board, 'id' | 'name' | 'columns' | 'overview'>>(
    `SELECT b.id, b.name, b.columns, b.overview FROM wm_boards b
     WHERE jsonb_array_length(COALESCE(b.overview->'locations', '[]'::jsonb)) > 0
       AND EXISTS (SELECT 1 FROM wm_items i WHERE i.board_id = b.id AND i.per_clinic)
     ORDER BY b.name`);
  if (!boards.length) return new Map();
  const ids = boards.map((b) => b.id);
  const [items, marks] = await Promise.all([
    q<Item & { group_title: string; group_position: number }>(
      `SELECT i.id, i.board_id, i.group_id, i.name, i.position, i.values, i.per_clinic, i.clinic_scope, i.clinic_marker, i.parent_id,
              g.title AS group_title, g.position AS group_position
       FROM wm_items i JOIN wm_groups g ON g.id = i.group_id WHERE i.board_id = ANY($1) ORDER BY g.position, i.position`, [ids]),
    q<{ item_id: number; location: string; state: RolloutState }>(
      'SELECT r.item_id, r.location, r.state FROM wm_rollout r JOIN wm_items i ON i.id = r.item_id WHERE i.board_id = ANY($1)', [ids]),
  ]);
  const markOf = new Map(marks.map((m) => [`${m.item_id}|${m.location}`, m.state]));
  const today = todayISO();
  const itemsOf = new Map<number, typeof items>(ids.map((id) => [id, []]));
  for (const i of items) itemsOf.get(i.board_id)!.push(i);
  const weekOf = (userId: number) => {
    const managed = new Set(Object.entries(s.regionManagers ?? {}).filter(([, id]) => id === userId).map(([r]) => r));
    const mine = (clinic: string) => managed.has(regionOf.get(clinic) || 'Other');
    const leads = (clinic: string) => leadOf.get(clinic) === userId;
    const out: ClinicProject[] = [];
    for (const b of boards) {
      const list = itemsOf.get(b.id)!;
      const rules = clinicTaskRules(list, regionOf);
      // Steps are the clinic tasks with no subtasks, as on the Rollout tab's compliance score.
      const steps = list.filter((i) => rules.isClinicTask(i) && !FOLLOW_UP.test(i.name) && !list.some((k) => k.parent_id === i.id));
      const clinics: ClinicBlock[] = [];
      for (const clinic of (b.overview.locations ?? []) as string[]) {
        if (!mine(clinic) && !leads(clinic)) continue;
        const here = steps.filter((i) => rules.appliesAt(i, clinic));
        if (!here.length) continue;
        const todo: ClinicStep[] = [];
        let done = 0;
        for (const i of here) {
          const state = markOf.get(`${i.id}|${clinic}`);
          if (state) done++;
          const byLead = rules.byLead(i) && leadOf.get(clinic) != null;
          // Who acts: the lead marks lead-marked tasks (the manager when the clinic has no lead), and the manager confirms them.
          let action: ClinicStep['action'] | null = null;
          if (!state) action = (byLead ? leads(clinic) : mine(clinic)) ? 'mark' : null;
          else if (state === 'done' && byLead && mine(clinic)) action = 'confirm';
          if (!action) continue;
          const due = dueDate(b.columns, i);
          todo.push({ item_id: i.id, name: i.name, phase: i.group_title, due, late: !!due && due < today && action === 'mark', action });
        }
        clinics.push({ name: clinic, region: regionOf.get(clinic) || 'Other', done, total: here.length, steps: todo });
      }
      const open = clinics.reduce((t, c) => t + c.steps.length, 0);
      if (!clinics.length) continue;
      const regions = [...new Set(clinics.filter((c) => mine(c.name)).map((c) => c.region))];
      const role = regions.length ? `Regional manager, ${regions.join(', ')}` : 'Clinic lead';
      out.push({ board_id: b.id, board_name: b.name, role, clinics, open, late: clinics.reduce((t, c) => t + c.steps.filter((x) => x.late).length, 0) });
    }
    return out;
  };
  return new Map(people.map((u) => [u, weekOf(u)]));
}
