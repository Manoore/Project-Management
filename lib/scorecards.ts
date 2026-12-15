// Monthly location scorecards and quarterly project reviews: the routines that replace the status meeting.
import { q, tx } from './db';
import { HttpError } from './api';
import { getSettings } from './auth';
import { loadBoard } from './board-logic';
import { dayOf, dueColumn, itemState, todayISO } from './health';
import type { Board, Item, Measure, Review, ReviewDecision } from './types';

/** At or above the goal: at goal. Up to 20 points under it: coach. Further under: a training task is created. */
export const COACH_GAP = 20;
export const coachLine = (goal: number) => Math.max(0, goal - COACH_GAP);

export interface LocationScore { name: string; region: string; score: number | null; prev: number | null; answers: Record<string, boolean>; training: string | null }
export interface RegionScore { name: string; locations: LocationScore[]; score: number | null; prev: number | null; byQuestion: Record<string, number | null> }
/** For projects without clinics: the share of tasks due in the month that were done by their due date. */
export interface OnTime { score: number | null; prev: number | null; counted: number; late: { id: number; name: string; due: string; done: boolean }[] }
export interface Scorecard {
  board_id: number; board_name: string; month: string; questions: string[]; regions: RegionScore[]; overall: number | null;
  goal: number; coach: number; onTime: OnTime; outcomes: Pick<Measure, 'id' | 'name' | 'target' | 'baseline' | 'current' | 'updated_at'>[];
}

const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };

/** Tasks due in a month that were finished by their due date, out of those that are done or already past due. */
async function onTimeFor(board: Board, month: string): Promise<Omit<OnTime, 'prev'>> {
  const date = dueColumn(board.columns);
  if (!date) return { score: null, counted: 0, late: [] };
  const today = todayISO();
  const rows = await q<{ id: number; name: string; due: string; done_on: string | null; done: boolean }>(
    `SELECT id, name, values->>$2::text AS due, to_char(COALESCE(done_at, updated_at), 'YYYY-MM-DD') AS done_on, COALESCE(values->>$3::text = ANY($4::text[]), FALSE) AS done
     FROM wm_items WHERE board_id = $1 AND values->>$2::text BETWEEN $5 AND $6 ORDER BY values->>$2::text, id`,
    [board.id, date.id, board.columns.find((x) => x.type === 'status')?.id ?? '', board.columns.find((x) => x.type === 'status')?.labels?.filter((l) => l.done).map((l) => l.id) ?? [], `${month}-01`, monthEnd(month)]);
  const counted = rows.filter((r) => r.done || r.due < today);
  const late = counted.filter((r) => !r.done || (r.done_on ?? '') > r.due);
  return { score: pct(counted.length - late.length, counted.length), counted: counted.length, late: late.map(({ id, name, due, done }) => ({ id, name, due, done })) };
}


export const monthOf = (d = new Date()) => dayOf(d).slice(0, 7);
export function prevMonth(m: string) {
  const [y, mo] = m.split('-').map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
}
const pct = (yes: number, n: number) => (n ? Math.round((yes / n) * 100) : null);
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };

export async function scorecard(boardId: number, month: string): Promise<Scorecard> {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, 'Invalid month');
  await refreshAutoMeasures(boardId);
  const board = await loadBoard(boardId);
  const { locations: all } = await getSettings();
  const regionOf = new Map(all.map((l) => [l.name, l.region || 'Other']));
  const questions = board.overview.score_items;
  const rows = await q<{ month: string; location: string; question: string; yes: boolean }>(
    'SELECT month, location, question, yes FROM wm_scores WHERE board_id = $1 AND month IN ($2, $3)', [boardId, month, prevMonth(month)]);
  const training = await q<{ name: string }>("SELECT name FROM wm_items WHERE board_id = $1 AND name LIKE 'Training: %'", [boardId]);
  const locs: LocationScore[] = board.overview.locations.map((name) => {
    const mine = (m: string) => rows.filter((r) => r.location === name && r.month === m && questions.includes(r.question));
    const now = mine(month), before = mine(prevMonth(month));
    return {
      name, region: regionOf.get(name) ?? 'Other',
      score: pct(now.filter((r) => r.yes).length, now.length), prev: pct(before.filter((r) => r.yes).length, before.length),
      answers: Object.fromEntries(now.map((r) => [r.question, r.yes])),
      training: training.find((t) => t.name.startsWith(`Training: ${name} `) && t.name.endsWith(`(${month})`))?.name ?? null,
    };
  });
  const regions = [...new Set(locs.map((l) => l.region))].map((name) => {
    const list = locs.filter((l) => l.region === name);
    return {
      name, locations: list, score: avg(list.map((l) => l.score)), prev: avg(list.map((l) => l.prev)),
      byQuestion: Object.fromEntries(questions.map((qq) => {
        const ans = list.map((l) => l.answers[qq]).filter((v) => v !== undefined);
        return [qq, pct(ans.filter(Boolean).length, ans.length)];
      })),
    };
  });
  const [now, before] = await Promise.all([onTimeFor(board, month), onTimeFor(board, prevMonth(month))]);
  const goal = board.overview.compliance_goal ?? 90;
  return {
    board_id: board.id, board_name: board.name, month, questions, regions, overall: avg(locs.map((l) => l.score)),
    goal, coach: coachLine(goal), onTime: { ...now, prev: before.score },
    outcomes: board.overview.measures.map(({ id, name, target, baseline, current, updated_at }) => ({ id, name, target, baseline, current, updated_at })),
  };
}

/** Saves one clinic's yes/no answers for a month. A score under the project's coach line creates a training task, once. */
export async function saveScores(boardId: number, month: string, location: string, answers: Record<string, unknown>, userId: number) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, 'Invalid month');
  const score = await saveScoresTx(boardId, month, location, answers, userId);
  await refreshAutoMeasures(boardId);
  return score;
}

function saveScoresTx(boardId: number, month: string, location: string, answers: Record<string, unknown>, userId: number) {
  return tx(async (c) => {
    const board = await loadBoard(boardId, c);
    if (!board.overview.locations.includes(location)) throw new HttpError(400, 'That clinic is not part of this project');
    for (const [question, v] of Object.entries(answers)) {
      if (!board.overview.score_items.includes(question)) continue;
      if (v === null) { await c.query('DELETE FROM wm_scores WHERE board_id = $1 AND month = $2 AND location = $3 AND question = $4', [boardId, month, location, question]); continue; }
      await c.query(`INSERT INTO wm_scores (board_id, month, location, question, yes, updated_by) VALUES ($1, $2, $3, $4, $5, $6)
                     ON CONFLICT (board_id, month, location, question) DO UPDATE SET yes = EXCLUDED.yes, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
        [boardId, month, location, question, v === true, userId]);
    }
    const r = (await c.query<{ yes: number; n: number }>(
      `SELECT COUNT(*) FILTER (WHERE yes)::int AS yes, COUNT(*)::int AS n FROM wm_scores
       WHERE board_id = $1 AND month = $2 AND location = $3 AND question = ANY($4)`, [boardId, month, location, board.overview.score_items])).rows[0];
    const score = pct(r.yes, r.n);
    // Only a complete scorecard can trigger training, so a half-entered visit doesn't.
    const coach = coachLine(board.overview.compliance_goal ?? 90);
    if (score !== null && r.n === board.overview.score_items.length && score < coach) {
      const name = `Training: ${location} scored ${score}% (${month})`;
      const exists = await c.query("SELECT 1 FROM wm_items WHERE board_id = $1 AND name LIKE $2", [boardId, `Training: ${location} %(${month})`]);
      if (!exists.rowCount) {
        const group = (await c.query<{ id: number }>('SELECT id FROM wm_groups WHERE board_id = $1 ORDER BY position, id LIMIT 1', [boardId])).rows[0];
        if (group) {
          const person = board.columns.find((x) => x.type === 'person');
          const date = dueColumn(board.columns);
          const status = board.columns.find((x) => x.type === 'status');
          const due = new Date(); due.setUTCDate(due.getUTCDate() + 14);
          const values: Record<string, unknown> = {};
          if (person && board.overview.owner_id) values[person.id] = [board.overview.owner_id];
          if (date) values[date.id] = due.toISOString().slice(0, 10);
          if (status?.labels?.[0]) values[status.id] = status.labels[0].id;
          const it = await c.query<{ id: number }>('INSERT INTO wm_items (board_id, group_id, name, values, position, created_by) VALUES ($1, $2, $3, $4, (SELECT COALESCE(MIN(position), 1) - 1 FROM wm_items WHERE group_id = $2), $5) RETURNING id',
            [boardId, group.id, name, JSON.stringify(values), userId]);
          await c.query('INSERT INTO wm_activity (board_id, item_id, user_id, text) VALUES ($1, $2, $3, $4)',
            [boardId, it.rows[0].id, userId, `Created automatically: ${location} scored under ${coach}%`]);
          if (board.overview.owner_id) await c.query('INSERT INTO wm_notifications (user_id, item_id, board_id, text) VALUES ($1, $2, $3, $4)',
            [board.overview.owner_id, it.rows[0].id, boardId, `${location} scored ${score}% on ${board.name}. A training task was created.`]);
        }
      }
    }
    return score;
  });
}

const addDays = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Every 90 days from a project's start, its owner reviews it. Keeps one open review per started project. */
export async function ensureReviews() {
  const boards = await q<{ id: number; start: string }>(
    `SELECT b.id, b.overview->>'start' AS start FROM wm_boards b
     WHERE COALESCE(b.overview->>'start', '') <> '' AND NOT EXISTS (SELECT 1 FROM wm_reviews r WHERE r.board_id = b.id AND r.status = 'open')`);
  for (const b of boards) {
    const last = (await q<{ due: string }>("SELECT to_char(MAX(due), 'YYYY-MM-DD') AS due FROM wm_reviews WHERE board_id = $1", [b.id]))[0]?.due;
    await q('INSERT INTO wm_reviews (board_id, due) VALUES ($1, $2) ON CONFLICT DO NOTHING', [b.id, addDays(last || b.start, 90)]);
  }
}

export const REVIEW_SELECT = `SELECT r.id, r.board_id, b.name AS board_name, to_char(r.due, 'YYYY-MM-DD') AS due, r.status, r.notes, r.decision,
  r.decided_by, r.decided_at FROM wm_reviews r JOIN wm_boards b ON b.id = r.board_id`;

export async function saveReview(id: number, notes: unknown, decision: unknown, userId: number): Promise<Review> {
  const d = decision === undefined || decision === null ? null : String(decision);
  if (d && !['continue', 'adjust', 'pause'].includes(d)) throw new HttpError(400, 'Invalid decision');
  const rows = await q<Review>(
    `UPDATE wm_reviews SET notes = COALESCE($2, notes),
       decision = COALESCE($3, decision), status = CASE WHEN $3::text IS NULL THEN status ELSE 'decided' END,
       decided_by = CASE WHEN $3::text IS NULL THEN decided_by ELSE $4 END, decided_at = CASE WHEN $3::text IS NULL THEN decided_at ELSE NOW() END
     WHERE id = $1 AND status = 'open' RETURNING id`,
    [id, notes === undefined ? null : String(notes).slice(0, 4000), d as ReviewDecision | null, userId]);
  if (!rows.length) throw new HttpError(409, 'This review is already decided');
  if (d) await ensureReviews();
  return (await q<Review>(`${REVIEW_SELECT} WHERE r.id = $1`, [id]))[0];
}

/**
 * Works out every success measure whose number comes from the app (the scorecard or the tasks)
 * and saves it, so the Overview, Scorecards, Company view and reviews all show the same number.
 * The scorecard ones use the latest month that has any answers, so a new month doesn't blank them.
 */
export async function refreshAutoMeasures(boardId: number) {
  const pre = await loadBoard(boardId).catch(() => null);
  if (!pre?.overview.measures.some((m) => m.source)) return;
  const sources = new Set(pre.overview.measures.map((m) => m.source).filter(Boolean));
  const values: Partial<Record<string, number | null>> = {};
  if (sources.has('clinics_at_goal') || sources.has('compliance_avg')) {
    const ov = pre.overview;
    const rows = await q<{ location: string; yes: number; n: number }>(
      `SELECT location, COUNT(*) FILTER (WHERE yes)::int AS yes, COUNT(*)::int AS n FROM wm_scores
       WHERE board_id = $1 AND question = ANY($2) AND location = ANY($3)
         AND month = (SELECT MAX(month) FROM wm_scores WHERE board_id = $1 AND question = ANY($2) AND location = ANY($3))
       GROUP BY location`, [boardId, ov.score_items, ov.locations]);
    const scores = rows.map((r) => pct(r.yes, r.n)).filter((x): x is number => x !== null);
    values.compliance_avg = avg(scores);
    values.clinics_at_goal = scores.length ? pct(scores.filter((x) => x >= (ov.compliance_goal ?? 90)).length, scores.length) : null;
  }
  if (sources.has('tasks_done')) {
    // Tasks, not subtasks: the same count as project progress.
    const items = await q<Item>('SELECT id, values FROM wm_items WHERE board_id = $1 AND parent_id IS NULL', [boardId]);
    values.tasks_done = pct(items.filter((i) => itemState(pre.columns, i).done).length, items.length);
  }
  if (sources.has('tasks_on_time')) values.tasks_on_time = (await onTimeFor(pre, monthOf())).score;
  await tx(async (c) => {
    await c.query('SELECT 1 FROM wm_boards WHERE id = $1 FOR UPDATE', [boardId]);
    const board = await loadBoard(boardId, c);
    let changed = false;
    const now = new Date().toISOString();
    const measures = board.overview.measures.map((m) => {
      if (!m.source || values[m.source] === undefined) return m;
      const v = values[m.source];
      const current = v === null ? '' : `${v}%`;
      const baseline = m.baseline || current;
      if (current === m.current && baseline === m.baseline) return m;
      changed = true;
      return { ...m, current, baseline, updated_at: now };
    });
    if (changed) await c.query("UPDATE wm_boards SET overview = jsonb_set(overview, '{measures}', $1::jsonb) WHERE id = $2", [JSON.stringify(measures), boardId]);
  });
}
