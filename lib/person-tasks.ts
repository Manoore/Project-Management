import { q } from './db';
import { NO_STATUS } from './assignments';
import { clinicsOfTasks, clinicWeeks } from './clinic-week';
import { dayOf, dueDate, itemState, todayISO } from './health';
import { endOfWeek, whenOf, type ListedTask } from './task-list';
import type { Board, Item } from './types';
import { TO_CONFIRM, TO_MARK } from './week-filter';

type Row = Pick<Item, 'id' | 'board_id' | 'group_id' | 'name' | 'values' | 'parent_id' | 'created_at' | 'updated_at' | 'position'>
  & { phase: string; parent_name: string | null; done_at: Date | null; stuck_note: string | null };

const SELECT = `SELECT i.id, i.board_id, i.group_id, i.name, i.values, i.parent_id, i.position, i.created_at, i.updated_at, i.done_at,
    g.title AS phase, p.name AS parent_name, n.body AS stuck_note
  FROM wm_items i JOIN wm_boards b ON b.id = i.board_id JOIN wm_groups g ON g.id = i.group_id
  LEFT JOIN wm_items p ON p.id = i.parent_id
  LEFT JOIN LATERAL (SELECT body FROM wm_updates u WHERE u.item_id = i.id AND u.body LIKE 'Stuck: %' ORDER BY u.id DESC LIMIT 1) n ON TRUE`;

async function listed(rows: Row[]): Promise<ListedTask[]> {
  const boards = await q<Pick<Board, 'id' | 'name' | 'columns'>>('SELECT id, name, columns FROM wm_boards WHERE id = ANY($1)', [[...new Set(rows.map((r) => r.board_id))]]);
  const boardOf = new Map(boards.map((b) => [b.id, b]));
  const today = todayISO(), weekEnd = endOfWeek(today);
  return rows.flatMap((r): ListedTask[] => {
    const b = boardOf.get(r.board_id);
    if (!b) return [];
    const st = itemState(b.columns, r);
    // Finished work with no recorded day counts as finished when it was last changed.
    const doneOn = st.done ? dayOf(new Date(r.done_at ?? r.updated_at)) : null;
    const label = (type: 'status' | 'priority') => { const c = b.columns.find((x) => x.type === type); return c?.labels?.find((l) => l.id === r.values[c.id]); };
    const status = label('status'), priority = label('priority');
    const due = dueDate(b.columns, r);
    return [{
      key: String(r.id), id: r.id, kind: r.parent_id ? 'subtask' : 'task', name: r.name, parent: r.parent_name,
      board_id: b.id, board_name: b.name, phase: r.phase,
      status: status?.label || NO_STATUS, status_color: status?.color ?? '#c4c9d0', priority: priority?.label ?? '', priority_color: priority?.color ?? '',
      done: st.done, stuck: !st.done && st.blocked, overdue: !st.done && !!due && due < today, when: whenOf({ ...st, due }, weekEnd),
      due, done_on: doneOn, stuck_note: !st.done && st.blocked ? (r.stuck_note ?? '').replace(/^Stuck: /, '') : '',
      people: [...new Set(b.columns.filter((c) => c.type === 'person').flatMap((c) => (r.values[c.id] as number[] | null) ?? []))],
      clinics: [],
    }];
  });
}

/** The subtasks of each of these tasks, whoever has them, in the order the project shows them. */
export async function subtasksOf(taskIds: number[]): Promise<Map<number, ListedTask[]>> {
  const out = new Map<number, ListedTask[]>();
  if (!taskIds.length) return out;
  const rows = await q<Row>(`${SELECT} WHERE i.parent_id = ANY($1) ORDER BY i.position, i.id`, [taskIds]);
  const parentOf = new Map(rows.map((r) => [r.id, r.parent_id!]));
  for (const t of await listed(rows)) {
    const p = parentOf.get(t.id)!;
    out.set(p, [...(out.get(p) ?? []), t]);
  }
  return out;
}

/**
 * Every task and subtask assigned to any of these people, open and finished, each task with its subtasks,
 * plus the clinic items waiting on them. `finishedSince` (a day) leaves out work finished before it.
 */
export async function tasksOfPeople(who: number[], finishedSince?: string): Promise<ListedTask[]> {
  if (!who.length) return [];
  const [rows, weeks] = await Promise.all([
    q<Row>(
      `${SELECT} WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(b.columns) c
         CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(i.values->(c->>'id')) = 'array' THEN i.values->(c->>'id') ELSE '[]'::jsonb END) v
         WHERE c->>'type' = 'person' AND v = ANY($1::text[]))
       ORDER BY i.id`, [who.map(String)]),
    clinicWeeks(who),
  ]);
  const out = (await listed(rows)).filter((t) => !finishedSince || !t.done_on || t.done_on >= finishedSince);
  const [clinicsOf, kids] = await Promise.all([clinicsOfTasks(out), subtasksOf(out.filter((t) => t.kind === 'task').map((t) => t.id))]);
  for (const t of out) {
    t.clinics = clinicsOf.get(t.id) ?? [];
    if (kids.has(t.id)) t.subtasks = kids.get(t.id);
  }
  const weekEnd = endOfWeek(todayISO());
  for (const [uid, projects] of weeks) {
    for (const p of projects) for (const c of p.clinics) for (const s of c.steps) {
      const confirm = s.action === 'confirm';
      out.push({
        key: `${uid}|${s.item_id}|${c.name}`, id: s.item_id, kind: 'clinic', name: s.name, parent: null,
        board_id: p.board_id, board_name: p.board_name, phase: s.phase,
        status: confirm ? TO_CONFIRM : TO_MARK, status_color: '#c4c9d0', priority: '', priority_color: '',
        done: false, stuck: false, overdue: s.late, when: whenOf({ done: false, started: confirm, due: s.due }, weekEnd),
        due: s.due, done_on: null, stuck_note: '', people: [uid], clinics: [c.name],
      });
    }
  }
  return out;
}

/** What one person has, plus the subtasks of their tasks that someone else has, or nobody yet. */
export async function myTasks(userId: number): Promise<ListedTask[]> {
  const own = await tasksOfPeople([userId]);
  const others = own.flatMap((t) => (t.subtasks ?? []).filter((s) => !s.people.includes(userId)));
  // A subtask can be for other clinics than its task, so its own setting decides.
  const clinicsOf = await clinicsOfTasks(others);
  return [...own, ...others.map((s): ListedTask => ({ ...s, kind: 'delegated', clinics: clinicsOf.get(s.id) ?? [] }))];
}
