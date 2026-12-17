import { json, requireAdmin, route } from '@/lib/api';
import { listTrash } from '@/lib/trash';

export const GET = route(async (_req, user) => {
  requireAdmin(user);
  return json(await listTrash());
});
