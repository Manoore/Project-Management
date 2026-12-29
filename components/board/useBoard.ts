'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClinicMarker, ClinicScope, Repeat, Automation, AutomationAction, AutomationTrigger, Board, HandoffPlan, Overview, RolloutMark, RolloutState, PlacePlan, PlanPlace, Label, CellValue, Column, ColumnType, Group, Item } from '@/lib/types';
import { PRIORITY_LABELS, STATUS_LABELS } from '@/lib/types';
import { api, attempt, stuckMessage, toast } from '../api';
import { hoursColumns } from '@/lib/health';
import { mergePlans, type PlanPatch } from '@/lib/rollout-plan';

export interface BoardData { board: Board; groups: Group[]; items: Item[]; automations: Automation[]; rollout: RolloutMark[]; plans: PlacePlan[] }
export type ItemPatch = { name?: string; group_id?: number; position?: number; values?: Record<string, CellValue>; handoff?: HandoffPlan | null; depends_on?: number[]; repeat?: Repeat | null; per_clinic?: boolean; clinic_scope?: ClinicScope | null; clinic_marker?: ClinicMarker | null };

const TITLES: Record<ColumnType, string> = {
  status: 'Status', priority: 'Priority', person: 'Person', date: 'Date', timeline: 'Timeline',
  text: 'Text', numbers: 'Numbers', checkbox: 'Checkbox',
};

export function newColumn(type: ColumnType, defaults?: { status?: Label[]; priority?: Label[] }): Column {
  const c: Column = { id: `c_${Math.random().toString(36).slice(2, 9)}`, title: TITLES[type], type };
  if (type === 'status') c.labels = (defaults?.status?.length ? defaults.status : STATUS_LABELS).map((l) => ({ ...l }));
  if (type === 'priority') c.labels = (defaults?.priority?.length ? defaults.priority : PRIORITY_LABELS).map((l) => ({ ...l }));
  return c;
}

export function useBoard(boardId: number) {
  const [data, setData] = useState<BoardData | null>(null);
  const [error, setError] = useState('');
  /** A task just marked done whose actual hours are still empty. */
  const [askHours, setAskHours] = useState<number | null>(null);
  const dataRef = useRef<BoardData | null>(null);
  dataRef.current = data;

  const load = useCallback(async () => {
    try { setData(await api<BoardData>(`/boards/${boardId}`)); setError(''); }
    catch (e) { setError((e as Error).message); }
  }, [boardId]);
  useEffect(() => { setData(null); load(); }, [load]);

  const patchLocal = (fn: (d: BoardData) => BoardData) => setData((d) => (d ? fn(d) : d));
  // Success measures that count tasks are recalculated by the server whenever tasks change; fetch the new readings.
  const syncMeasures = useCallback(async () => {
    if (!dataRef.current?.board.overview.measures.some((m) => m.source === 'tasks_done' || m.source === 'tasks_on_time')) return;
    try {
      const { board } = await api<{ board: Board }>(`/boards/${boardId}?part=board`);
      patchLocal((d) => ({ ...d, board: { ...d.board, overview: board.overview } }));
    } catch { /* the next full load picks it up */ }
  }, [boardId]);
  // Subtasks always follow their parent's phase.
  const replaceItem = (item: Item) => patchLocal((d) => ({ ...d, items: d.items.map((i) => (i.id === item.id ? { ...i, ...item }
    : item.group_id !== undefined && i.parent_id === item.id ? { ...i, group_id: item.group_id } : i)) }));

  const updateItem = useCallback(async (id: number, patch: ItemPatch) => {
    const before = dataRef.current?.items.find((i) => i.id === id);
    patchLocal((d) => ({
      ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch, values: { ...i.values, ...(patch.values ?? {}) } }
        : patch.group_id !== undefined && i.parent_id === id ? { ...i, group_id: patch.group_id } : i)),
    }));
    try {
      const item = await api<Item>(`/items/${id}`, 'PATCH', patch);
      replaceItem(item);
      if (item.stuck_told !== undefined) toast(stuckMessage(item.stuck_told));
      if (patch.values) syncMeasures();
      const cols = dataRef.current?.board.columns ?? [];
      const status = cols.find((c) => c.type === 'status');
      const actual = hoursColumns(cols).actual;
      const finished = !!(status && patch.values && status.id in patch.values && status.labels?.find((l) => l.id === patch.values![status.id])?.done);
      // Finishing a handed-off or repeating task (or a confirmation) adds or changes other tasks on the board.
      if (finished && (item.handoff || item.repeat || before?.name.startsWith('Confirm: '))) load();
      if (status && actual && patch.values && status.id in patch.values && item.values[actual.id] == null
        && status.labels?.find((l) => l.id === patch.values![status.id])?.done) setAskHours(id);
      return item;
    } catch (e) {
      toast((e as Error).message);
      if (before) replaceItem(before);
    }
  }, [load, syncMeasures]);

  const addItem = useCallback(async (groupId: number, name: string, values?: Record<string, CellValue>, top = false, parentId?: number) => {
    const item = await attempt(api<Item>('/items', 'POST', { board_id: boardId, group_id: groupId, name, values, top, parent_id: parentId }));
    if (item) { patchLocal((d) => ({ ...d, items: [...d.items, item] })); syncMeasures(); }
    return item;
  }, [boardId, syncMeasures]);

  const deleteItems = useCallback(async (ids: number[]) => {
    // Deleting a task deletes its subtasks too.
    patchLocal((d) => ({ ...d, items: d.items.filter((i) => !ids.includes(i.id) && !(i.parent_id && ids.includes(i.parent_id))) }));
    const ok = await attempt(ids.length === 1 ? api(`/items/${ids[0]}`, 'DELETE') : api('/items/bulk', 'POST', { ids, action: 'delete' }));
    if (!ok) load(); else syncMeasures();
  }, [load, syncMeasures]);

  const moveItems = useCallback(async (ids: number[], groupId: number) => {
    patchLocal((d) => ({ ...d, items: d.items.map((i) => (ids.includes(i.id) || (i.parent_id && ids.includes(i.parent_id)) ? { ...i, group_id: groupId } : i)) }));
    if (!(await attempt(api('/items/bulk', 'POST', { ids, action: 'move', group_id: groupId })))) load();
  }, [load]);

  const assignItems = useCallback(async (ids: number[], columnId: string, people: number[], replace: boolean) => {
    const r = await attempt(api<{ changed: number }>('/items/bulk', 'POST', { ids, action: 'assign', column_id: columnId, people, replace }));
    // Automations can change more than the person, so read the tasks back.
    if (r) await load();
    return r;
  }, [load]);

  const saveBoard = useCallback(async (patch: { name?: string; description?: string; columns?: Column[]; overview?: Overview }) => {
    patchLocal((d) => ({ ...d, board: { ...d.board, ...patch } }));
    const b = await attempt(api<Board>(`/boards/${boardId}`, 'PATCH', patch));
    if (b) patchLocal((d) => ({ ...d, board: b })); else load();
    return b;
  }, [boardId, load]);

  // Overview edits send only the fields that changed and the server merges them, so two quick
  // edits can't overwrite each other. Only the newest response is applied locally.
  const overviewSeq = useRef(0);
  const saveOverview = useCallback(async (patch: Partial<Overview>) => {
    const seq = ++overviewSeq.current;
    patchLocal((d) => ({ ...d, board: { ...d.board, overview: { ...d.board.overview, ...patch } } }));
    const b = await attempt(api<Board>(`/boards/${boardId}`, 'PATCH', { overview: patch }));
    if (seq !== overviewSeq.current) return b;
    if (b) patchLocal((d) => ({ ...d, board: { ...d.board, overview: b.overview } })); else load();
    return b;
  }, [boardId, load]);

  const setRollout = useCallback(async (itemId: number, location: string, state: RolloutState | null) => {
    const before = dataRef.current?.rollout ?? [];
    const rest = before.filter((r) => !(r.item_id === itemId && r.location === location));
    patchLocal((d) => ({ ...d, rollout: state ? [...rest, { item_id: itemId, location, state, updated_by: null, updated_at: new Date().toISOString() }] : rest }));
    if (!(await attempt(api(`/items/${itemId}/rollout`, 'POST', { location, state })))) patchLocal((d) => ({ ...d, rollout: before }));
  }, []);

  /** Sets who does these clinic tasks at these regions or clinics, and by when. */
  const setPlan = useCallback(async (itemIds: number[], places: PlanPlace[], patch: PlanPatch) => {
    patchLocal((d) => ({ ...d, plans: mergePlans(d.plans, itemIds, places, patch) }));
    const ok = await attempt(api(`/boards/${boardId}/rollout-plan`, 'POST', { item_ids: itemIds, places, ...patch }));
    if (!ok) load();
    return !!ok;
  }, [boardId, load]);

  const setColumns = useCallback((columns: Column[]) => saveBoard({ columns }), [saveBoard]);

  const addGroup = useCallback(async (top = false, title = 'New phase') => {
    const g = await attempt(api<Group>(`/boards/${boardId}/groups`, 'POST', { title, top }));
    if (g) patchLocal((d) => ({ ...d, groups: top ? [g, ...d.groups] : [...d.groups, g] }));
  }, [boardId]);

  const updateGroup = useCallback(async (id: number, patch: Partial<Group>) => {
    patchLocal((d) => ({ ...d, groups: d.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
    if (!(await attempt(api(`/groups/${id}`, 'PATCH', patch)))) load();
  }, [load]);

  const deleteGroup = useCallback(async (id: number) => {
    const ok = await attempt(api(`/groups/${id}`, 'DELETE'));
    if (ok) { patchLocal((d) => ({ ...d, groups: d.groups.filter((g) => g.id !== id), items: d.items.filter((i) => i.group_id !== id) })); syncMeasures(); }
  }, [syncMeasures]);

  const addAutomation = useCallback(async (trigger: AutomationTrigger, action: AutomationAction) => {
    const a = await attempt(api<Automation>(`/boards/${boardId}/automations`, 'POST', { trigger, action }));
    if (a) patchLocal((d) => ({ ...d, automations: [...d.automations, a] }));
    return a;
  }, [boardId]);

  const toggleAutomation = useCallback(async (id: number, enabled: boolean) => {
    patchLocal((d) => ({ ...d, automations: d.automations.map((a) => (a.id === id ? { ...a, enabled } : a)) }));
    await attempt(api(`/automations/${id}`, 'PATCH', { enabled }));
  }, []);

  const deleteAutomation = useCallback(async (id: number) => {
    patchLocal((d) => ({ ...d, automations: d.automations.filter((a) => a.id !== id) }));
    await attempt(api(`/automations/${id}`, 'DELETE'));
  }, []);

  return {
    data, error, load, askHours, setAskHours, saveOverview, setRollout, setPlan, updateItem, addItem, deleteItems, moveItems, assignItems, saveBoard, setColumns,
    addGroup, updateGroup, deleteGroup, addAutomation, toggleAutomation, deleteAutomation, replaceItem,
  };
}

export type BoardApi = ReturnType<typeof useBoard>;
