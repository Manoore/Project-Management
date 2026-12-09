import { body, id, json, route, HttpError, requireFeature } from '@/lib/api';
import { monthOf, saveScores, scorecard } from '@/lib/scorecards';

export const GET = route(async (req, user, p) => {
  requireFeature(user, 'scorecards', 'report');
  const month = new URL(req.url).searchParams.get('month') || monthOf();
  return json(await scorecard(id(p.id), month));
});

export const POST = route(async (req, user, p) => {
  requireFeature(user, 'scorecards');
  const b = await body(req);
  if (!b.answers || typeof b.answers !== 'object') throw new HttpError(400, 'Invalid answers');
  const score = await saveScores(id(p.id), String(b.month ?? ''), String(b.location ?? ''), b.answers as Record<string, unknown>, user.id);
  return json({ score });
});
