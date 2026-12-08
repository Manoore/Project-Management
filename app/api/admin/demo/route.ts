import { json, requireAdmin, route } from '@/lib/api';
import { loadDemo, removeDemo } from '@/lib/demo';

export const POST = route(async (_req, user) => {
  requireAdmin(user);
  await loadDemo(user.id);
  return json({ ok: true });
});

export const DELETE = route(async (_req, user) => {
  requireAdmin(user);
  await removeDemo();
  return json({ ok: true });
});
