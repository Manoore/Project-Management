import { after } from 'next/server';
import { q } from '@/lib/db';
import { json, route } from '@/lib/api';
import { HANDOFF_SELECT, runTimedRules } from '@/lib/handoffs';
import { clinicsOfTasks, clinicWeek } from '@/lib/clinic-week';
import { subtasksOf } from '@/lib/person-tasks';
import type { Column, Handoff, Item } from '@/lib/types';

export const GET = route(async (_req, user) => {
  const items = await q<Item & { board_name: string; group_title: string; group_color: string; columns: Column[] }>(
    `SELECT i.id, i.board_id, i.group_id, i.name, i.position, i.parent_id, p.name AS parent_name, i.values, i.created_at, i.updated_at,
            b.name AS board_name, b.columns, g.title AS group_title, g.color AS group_color
     FROM wm_items i JOIN wm_boards b ON b.id = i.board_id JOIN wm_groups g ON g.id = i.group_id LEFT JOIN wm_items p ON p.id = i.parent_id
     WHERE EXISTS (SELECT 1 FROM jsonb_each(i.values) e WHERE jsonb_typeof(e.value) = 'array' AND e.value @> to_jsonb($1::int))
     ORDER BY i.updated_at DESC LIMIT 500`, [user.id]);
  // Alerts run after the response is sent, so a page never waits on them.
  after(() => runTimedRules());
  const [confirm, clinics, clinicsOf, kids] = await Promise.all([
    q<Handoff>(`${HANDOFF_SELECT} WHERE h.status = 'open' AND h.to_user = $1 ORDER BY h.due NULLS LAST`, [user.id]),
    clinicWeek(user.id),
    clinicsOfTasks(items),
    subtasksOf(items.filter((i) => !i.parent_id).map((i) => i.id)),
  ]);
  return json({ items: items.map((i) => ({ ...i, clinics: clinicsOf.get(i.id) ?? [], subtasks: kids.get(i.id) })), confirm, clinics });
});
