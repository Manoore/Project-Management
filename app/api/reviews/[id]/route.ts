import { one } from '@/lib/db';
import { body, id, json, route, HttpError, requireFeature } from '@/lib/api';
import { saveReview } from '@/lib/scorecards';

/** Owner, sponsor or an admin records a review's notes and decision. */
export const PATCH = route(async (req, user, p) => {
  requireFeature(user, 'scorecards');
  const reviewId = id(p.id);
  const r = await one<{ owner_id: number | null; sponsor_id: number | null }>(
    `SELECT (b.overview->>'owner_id')::int AS owner_id, (b.overview->>'sponsor_id')::int AS sponsor_id
     FROM wm_reviews r JOIN wm_boards b ON b.id = r.board_id WHERE r.id = $1`, [reviewId]);
  if (!r) throw new HttpError(404, 'Review not found');
  if (user.role !== 'admin' && user.id !== r.owner_id && user.id !== r.sponsor_id) throw new HttpError(403, "Only the project's owner, its sponsor or an admin can record the review");
  const b = await body(req);
  return json(await saveReview(reviewId, b.notes, b.decision, user.id));
});
