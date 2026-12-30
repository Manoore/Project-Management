import type { Workspace } from '@/lib/types';
import { api, toast } from './api';
import { askText } from './dialogs';

// Every place that picks a department offers the list from Admin → Dropdown lists. A project sits in a sidebar
// department, which is made the first time someone picks a listed department that has none yet.

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const NEW = 'new:';
export const EMPTY_LIST = 'The department list is empty. An admin can add departments in Admin → Dropdown lists.';

/** The departments to offer, each with the value to give `departmentId`. `keep` is one already in use, shown even when it isn't on the list. */
export function departmentChoices(departments: string[], workspaces: Workspace[], keep?: number | null) {
  const listed = departments.map((name) => ({ value: String(workspaces.find((w) => same(w.name, name))?.id ?? `${NEW}${name}`), label: name }));
  // With no list yet, the departments already in the sidebar are the only ones there are.
  const extra = workspaces.filter((w) => (!departments.length || w.id === keep) && !listed.some((c) => c.value === String(w.id)));
  return [...listed, ...extra.map((w) => ({ value: String(w.id), label: w.name }))];
}

/** The choice for a department by name, such as the one written on an imported sheet or the person's own. */
export const choiceNamed = (choices: { value: string; label: string }[], name: string | undefined) => choices.find((c) => !!name && same(c.label, name))?.value;

/** The sidebar department for a choice, made now if it isn't there yet. */
export async function departmentId(value: string): Promise<number> {
  return value.startsWith(NEW) ? (await api<{ id: number }>('/workspaces', 'POST', { name: value.slice(NEW.length) })).id : Number(value);
}

/** Asks for a department from the list that isn't in the sidebar yet. Null when cancelled or when there is none left. */
export async function askDepartment(title: string, departments: string[], taken: string[], action?: string): Promise<string | null> {
  const left = departments.filter((d) => !taken.some((t) => same(t, d)));
  if (!left.length) {
    toast(departments.length ? 'Every department on the list is already here. An admin can add more in Admin → Dropdown lists.' : EMPTY_LIST);
    return null;
  }
  return askText({ title, label: 'Department', options: left, action });
}
