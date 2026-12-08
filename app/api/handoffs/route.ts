import { q } from '@/lib/db';
import { json, route } from '@/lib/api';
import { getSettings } from '@/lib/auth';
import { HANDOFF_SELECT, runTimedRules } from '@/lib/handoffs';
import type { Handoff } from '@/lib/types';

export const GET = route(async () => {
  await runTimedRules();
  const [open, recent, settings] = await Promise.all([
    q<Handoff>(`${HANDOFF_SELECT} WHERE h.status = 'open' ORDER BY h.created_at`),
    q<Handoff>(`${HANDOFF_SELECT} WHERE h.status <> 'open' AND h.resolved_at > NOW() - INTERVAL '30 days' ORDER BY h.resolved_at DESC LIMIT 50`),
    getSettings(),
  ]);
  return json({ open, recent, rules: settings.rules });
});
