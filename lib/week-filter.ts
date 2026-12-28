// Quick filters on My tasks: by task name, status, project and clinic.
import type { ClinicProject } from './clinic-week';
import type { Handoff } from './types';

export interface WeekFilter { task: string; status: string; project: string; clinic: string }
export const NO_FILTER: WeekFilter = { task: '', status: '', project: '', clinic: '' };
/** Clinic items and handoffs have no status label, so they are filtered by what they wait for. */
export const TO_MARK = 'Clinic item to mark done';
export const TO_CONFIRM = 'To confirm';

export const isFiltering = (f: WeekFilter) => !!(f.task.trim() || f.status || f.project || f.clinic);
const named = (name: string, f: WeekFilter) => name.toLowerCase().includes(f.task.trim().toLowerCase());

export function taskFits(t: { name: string; board_id: number; status: string; clinics: string[] }, f: WeekFilter) {
  return named(t.name, f) && (!f.status || t.status === f.status) && (!f.project || String(t.board_id) === f.project)
    && (!f.clinic || t.clinics.includes(f.clinic));
}

/** Handoffs are between departments, not clinics, so picking a clinic hides them. */
export function handoffFits(h: Pick<Handoff, 'ask' | 'board_id'>, f: WeekFilter) {
  return named(h.ask, f) && (!f.status || f.status === TO_CONFIRM) && (!f.project || String(h.board_id) === f.project) && !f.clinic;
}

/** The clinic blocks that fit, with their open and late counts recounted. */
export function filterClinics(projects: ClinicProject[], f: WeekFilter): ClinicProject[] {
  const bySteps = !!(f.task.trim() || f.status);
  return projects.filter((p) => !f.project || String(p.board_id) === f.project).map((p) => {
    const clinics = p.clinics.filter((c) => !f.clinic || c.name === f.clinic)
      .map((c) => ({ ...c, steps: c.steps.filter((s) => named(s.name, f) && (!f.status || f.status === (s.action === 'mark' ? TO_MARK : TO_CONFIRM))) }))
      // A clinic whose items are only hidden must not be listed as having nothing waiting.
      .filter((c) => !bySteps || c.steps.length);
    return { ...p, clinics, open: clinics.reduce((n, c) => n + c.steps.length, 0), late: clinics.reduce((n, c) => n + c.steps.filter((s) => s.late).length, 0) };
  }).filter((p) => p.clinics.length);
}
