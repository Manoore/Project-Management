import { q } from '@/lib/db';
import { body, id, json, route, HttpError, requireFeature } from '@/lib/api';
import { cleanIdea, IDEA_SELECT } from '@/lib/ideas';
import type { Idea } from '@/lib/types';

export const PATCH = route(async (req, user, p) => {
  requireFeature(user, 'ideas');
  const iid = id(p.id);
  const f = cleanIdea(await body(req), false);
  const cols = Object.keys(f);
  if (cols.length) {
    await q(`UPDATE wm_ideas SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = NOW() WHERE id = $${cols.length + 1}`,
      [...Object.values(f), iid]);
  }
  const [idea] = await q<Idea>(`${IDEA_SELECT} WHERE i.id = $1`, [iid]);
  if (!idea) throw new HttpError(404, 'Idea not found');
  return json(idea);
});

export const DELETE = route(async (_req, user, p) => {
  requireFeature(user, 'ideas');
  await q('DELETE FROM wm_ideas WHERE id = $1', [id(p.id)]);
  return json({ ok: true });
});
