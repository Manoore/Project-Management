import { body, id, json, route, HttpError } from '@/lib/api';
import { answerHandoff } from '@/lib/handoffs';

export const POST = route(async (req, user, p) => {
  const b = await body(req);
  if (b.answer !== 'confirm' && b.answer !== 'not_right') throw new HttpError(400, 'Answer confirm or not_right');
  await answerHandoff(id(p.id), b.answer, String(b.note ?? '').trim(), user.id, user.name);
  return json({ ok: true });
});
