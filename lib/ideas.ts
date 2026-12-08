import { HttpError } from './api';
import { IDEA_KINDS, IDEA_STAGES } from './types';

const PRIORITIES = ['low', 'medium', 'high', 'critical'];
export const IDEA_SELECT = 'SELECT i.*, b.name AS board_name FROM wm_ideas i LEFT JOIN wm_boards b ON b.id = i.board_id';

/** Validates the editable fields of an idea and returns only the ones present. */
export function cleanIdea(b: Record<string, unknown>, creating: boolean) {
  const out: Record<string, unknown> = {};
  if (creating || b.title !== undefined) {
    const t = String(b.title ?? '').trim();
    if (!t) throw new HttpError(400, 'Give the idea a title');
    out.title = t.slice(0, 200);
  }
  if (b.description !== undefined) out.description = String(b.description).slice(0, 10000);
  if (b.kind !== undefined) {
    if (!IDEA_KINDS.some((k) => k.id === b.kind)) throw new HttpError(400, 'Invalid type');
    out.kind = b.kind;
  }
  if (b.stage !== undefined) {
    if (!IDEA_STAGES.some((k) => k.id === b.stage) || b.stage === 'converted') throw new HttpError(400, 'Invalid stage');
    out.stage = b.stage;
  }
  if (b.priority !== undefined) {
    if (!PRIORITIES.includes(String(b.priority))) throw new HttpError(400, 'Invalid priority');
    out.priority = b.priority;
  }
  for (const k of ['owner_id', 'workspace_id'] as const) {
    if (b[k] !== undefined) out[k] = b[k] === null || b[k] === '' ? null : Number(b[k]) || null;
  }
  if (b.details !== undefined) {
    if (typeof b.details !== 'object' || b.details === null || Array.isArray(b.details)) throw new HttpError(400, 'Invalid details');
    const d: Record<string, string> = {};
    for (const [k, v] of Object.entries(b.details as Record<string, unknown>).slice(0, 60)) d[k.slice(0, 60)] = String(v ?? '').slice(0, 5000);
    out.details = JSON.stringify(d);
  }
  return out;
}
