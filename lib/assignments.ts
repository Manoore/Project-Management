// Who has what: every task with its project, phase, status and the people and teams assigned to it.
import type { Board, Item } from './types';
import { dueDate, itemState, todayISO } from './health';

export interface AssignedTask {
  id: number; name: string; board_id: number; board_name: string; phase: string;
  status: string; status_color: string; done: boolean; overdue: boolean; due: string | null;
  people: number[]; teams: string[];
}
export const UNASSIGNED = 'Unassigned';
export const NO_TEAM = 'No team set';
export const NO_STATUS = 'No status';

export function assignedTasks(
  boards: Pick<Board, 'id' | 'name' | 'columns'>[], groups: { id: number; title: string }[], items: Item[],
  users: { id: number; department: string }[], today = todayISO(),
): AssignedTask[] {
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const phase = new Map(groups.map((g) => [g.id, g.title]));
  const team = new Map(users.map((u) => [u.id, u.department || NO_TEAM]));
  const out: AssignedTask[] = [];
  for (const i of items) {
    const b = boardById.get(i.board_id);
    if (!b) continue;
    const statusCol = b.columns.find((c) => c.type === 'status');
    const label = statusCol?.labels?.find((l) => l.id === i.values[statusCol.id]);
    const people = [...new Set(b.columns.filter((c) => c.type === 'person')
      .flatMap((c) => ((i.values[c.id] as number[] | null) ?? []).filter((u) => team.has(u))))];
    const done = itemState(b.columns, i).done;
    const due = dueDate(b.columns, i);
    out.push({
      id: i.id, name: i.name, board_id: b.id, board_name: b.name, phase: phase.get(i.group_id) ?? '',
      status: label?.label || NO_STATUS, status_color: label?.color ?? '#c4c9d0', done,
      overdue: !done && !!due && due < today, due, people,
      teams: people.length ? [...new Set(people.map((u) => team.get(u)!))] : [],
    });
  }
  return out;
}
