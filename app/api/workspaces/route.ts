import { q } from '@/lib/db';
import { body, json, route, text } from '@/lib/api';
import { PALETTE } from '@/lib/types';

export const POST = route(async (req) => {
  const b = await body(req);
  const name = text(b.name, 'Department name', 80);
  const [w] = await q('INSERT INTO wm_workspaces (name, color, position) VALUES ($1, $2, (SELECT COALESCE(MAX(position),0)+1 FROM wm_workspaces)) RETURNING id',
    [name, PALETTE[Math.floor(Math.random() * 11)]]);
  return json(w, 201);
});
