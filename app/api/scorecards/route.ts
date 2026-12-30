import { openBoards } from '@/lib/access';
import { q } from '@/lib/db';
import { json, route, requireFeature } from '@/lib/api';
import { REVIEW_SELECT, ensureReviews } from '@/lib/scorecards';
import type { Review } from '@/lib/types';

export const GET = route(async (_req, user) => {
  requireFeature(user, 'scorecards', 'report');
  await ensureReviews();
  const open = await openBoards(user);
  const [projects, reviews] = await Promise.all([
    q<{ id: number; name: string; questions: number; locations: number; owner_id: number | null; sponsor_id: number | null; goal: string; department: string; places: string[] }>(
      `SELECT id, name, jsonb_array_length(COALESCE(overview->'score_items', '[]')) AS questions,
              jsonb_array_length(COALESCE(overview->'locations', '[]')) AS locations,
              (overview->>'owner_id')::int AS owner_id, (overview->>'sponsor_id')::int AS sponsor_id,
              COALESCE(overview->>'goal', '') AS goal, COALESCE(overview->>'department', '') AS department,
              COALESCE(overview->'locations', '[]') AS places
       FROM wm_boards WHERE ($1::int[] IS NULL OR id = ANY($1)) ORDER BY position, id`, [open && [...open]]),
    q<Review>(`${REVIEW_SELECT} WHERE (r.status = 'open' OR r.decided_at > NOW() - INTERVAL '120 days') AND ($1::int[] IS NULL OR r.board_id = ANY($1)) ORDER BY r.status DESC, r.due`, [open && [...open]]),
  ]);
  return json({ projects, reviews });
});
