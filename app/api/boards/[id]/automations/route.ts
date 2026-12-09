import { q } from '@/lib/db';
import { body, id, json, requireAdmin, route, HttpError } from '@/lib/api';
import { loadBoard } from '@/lib/board-logic';
import type { Automation, AutomationAction, AutomationTrigger } from '@/lib/types';

const TRIGGERS = ['item_created', 'status_change', 'person_assigned'];
const ACTIONS = ['set_status', 'move_to_group', 'notify', 'assign_person', 'set_date_today'];

function cleanRecipe(t: AutomationTrigger, a: AutomationAction) {
  if (!t || !TRIGGERS.includes(t.type)) throw new HttpError(400, 'Choose a trigger');
  if (!a || !ACTIONS.includes(a.type)) throw new HttpError(400, 'Choose an action');
  const trigger: AutomationTrigger = { type: t.type };
  if (t.columnId) trigger.columnId = String(t.columnId);
  if (t.labelId) trigger.labelId = String(t.labelId);
  if (t.type !== 'item_created' && !trigger.columnId) throw new HttpError(400, 'Choose a column for the trigger');
  const action: AutomationAction = { type: a.type };
  if (a.columnId) action.columnId = String(a.columnId);
  if (a.labelId) action.labelId = String(a.labelId);
  if (a.groupId) action.groupId = Number(a.groupId);
  if (a.userId) action.userId = Number(a.userId);
  if (a.message) action.message = String(a.message).slice(0, 200);
  return { trigger, action };
}

export const POST = route(async (req, user, p) => {
  requireAdmin(user);
  const board = await loadBoard(id(p.id));
  const b = await body<{ trigger: AutomationTrigger; action: AutomationAction }>(req);
  const { trigger, action } = cleanRecipe(b.trigger, b.action);
  const [a] = await q<Automation>('INSERT INTO wm_automations (board_id, trigger, action) VALUES ($1, $2, $3) RETURNING id, board_id, trigger, action, enabled, runs',
    [board.id, JSON.stringify(trigger), JSON.stringify(action)]);
  return json(a, 201);
});
