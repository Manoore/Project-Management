import { q } from '@/lib/db';
import { body, json, route, requireFeature } from '@/lib/api';
import { cleanIdea, IDEA_SELECT } from '@/lib/ideas';
import type { Idea } from '@/lib/types';

export const GET = route(async (_req, user) => {
  requireFeature(user, 'ideas');
  return json(await q<Idea>(`${IDEA_SELECT} ORDER BY i.updated_at DESC`));
});

export const POST = route(async (req, user) => {
  requireFeature(user, 'ideas');
  const f = cleanIdea(await body(req), true);
  const cols = [...Object.keys(f), 'submitted_by'];
  const [row] = await q<{ id: number }>(
    `INSERT INTO wm_ideas (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    [...Object.values(f), user.id]);
  const [idea] = await q<Idea>(`${IDEA_SELECT} WHERE i.id = $1`, [row.id]);
  return json(idea, 201);
});
