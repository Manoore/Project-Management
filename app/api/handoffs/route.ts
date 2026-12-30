import { after } from 'next/server';
import { openBoards } from '@/lib/access';
import { q } from '@/lib/db';
import { json, route, requireFeature } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { HANDOFF_SELECT, runTimedRules } from '@/lib/handoffs';
import type { Handoff } from '@/lib/types';
import { canOpenHandoffs, canSeeHandoff } from '@/lib/handoff-access';
import { HttpError } from '@/lib/api';

export const GET = route(async (_req, user) => {
  requireFeature(user, 'handoffs', 'report');
  // Alerts run after the response is sent, so a page never waits on them.
  after(() => runTimedRules());
  const boards = await openBoards(user);
  const [open, recent, settings] = await Promise.all([
    q<Handoff>(`${HANDOFF_SELECT} WHERE h.status = 'open' ORDER BY h.created_at`),
    q<Handoff>(`${HANDOFF_SELECT} WHERE h.status <> 'open' AND h.resolved_at > NOW() - INTERVAL '30 days' ORDER BY h.resolved_at DESC`),
    getSettings(),
  ]);
  const a = settings.handoffAccess;
  if (!canOpenHandoffs(user, a)) throw new HttpError(403, 'Only admins can see handoffs');
  const mine = (h: Handoff) => canSeeHandoff(h, user, a) && (!boards || boards.has(h.board_id) || h.from_user === user.id || h.to_user === user.id);
  return json({ open: open.filter(mine), recent: recent.filter(mine).slice(0, 50), rules: settings.rules, access: a });
});
