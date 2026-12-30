'use client';
import { clinicTaskRules } from '@/lib/clinic-task';
import { useApp } from '../Shell';
import { BULK_DELETE_LIMIT, canManageProject } from '@/lib/permissions';
import { askConfirm, askText } from '../dialogs';
import { Fragment, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { Column, Group, Item, Timeline } from '@/lib/types';
import { COLUMN_TYPES, MAX_COLUMN_WIDTH, PALETTE, REPEATS } from '@/lib/types';
import { Icon } from '../Icon';
import { Modal, Popover } from '../Popover';
import { Avatar, AvatarStack, Cell, InlineText, LabelEditor } from '../cells';
import { fmtNumber, onColor, shortDate } from '../util';
import { newColumn } from './useBoard';
import { toast } from '../api';
import { openSteps } from './WaitsOn';
import { dueColumn, itemState } from '@/lib/health';
import type { ViewProps } from './BoardView';
import { ColumnResizer, useSavedWidth } from './ColumnResizer';

const DEFAULT_W: Record<string, number> = { status: 140, priority: 130, person: 110, date: 120, timeline: 190, text: 180, numbers: 110, checkbox: 90 };
export const colWidth = (c: Column) => c.width ?? DEFAULT_W[c.type] ?? 140;

type Sort = { col: string; dir: 1 | -1 } | null;

export function TableView({ b, items, openItem, onlyGroups, focused }: ViewProps) {
  const { user, locations: allPlaces } = useApp();
  const data = b.data!;
  const cols = data.board.columns;
  // Clinic tasks show how many of their clinics are done, from the Rollout grid.
  const clinics = data.board.overview.locations;
  const regionOf = useMemo(() => new Map(allPlaces.map((l) => [l.name, l.region || 'Other'])), [allPlaces]);
  const clinicRules = useMemo(() => clinicTaskRules(data.items, regionOf), [data.items, regionOf]);
  const marked = useMemo(() => new Set(data.rollout.map((r) => `${r.item_id}|${r.location}`)), [data.rollout]);
  const clinicCount = (i: Item) => {
    if (!clinics.length || !clinicRules.anyMarked || !clinicRules.isClinicTask(i)) return null;
    const by = new Map<string, { done: number; total: number }>();
    let done = 0, total = 0;
    for (const l of clinics) {
      if (!clinicRules.appliesAt(i, l)) continue;
      const r = regionOf.get(l) || 'Other';
      const x = by.get(r) ?? { done: 0, total: 0 };
      const d = marked.has(`${i.id}|${l}`);
      x.total++; total++; if (d) { x.done++; done++; }
      by.set(r, x);
    }
    const regions = [...by.entries()].map(([r, x]) => `${r} ${x.done} of ${x.total}`).join(' · ');
    return { done, total, regions };
  };
  const waiting = (i: Item) => openSteps(i, data.items, cols);
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [sort, setSort] = useState<Sort>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [clinicDlg, setClinicDlg] = useState(false);
  const [assignDlg, setAssignDlg] = useState(false);
  // Spare width goes to the end of the row, not the name.
  const table = useRef<HTMLDivElement>(null);
  const [nameWidth, setNameWidth] = useSavedWidth('planascend.taskColumnWidth');
  const style = {
    '--grid': `6px 36px var(--name-w) ${cols.map((_, n) => `var(--col-${n})`).join(' ')} 48px 1fr`,
    '--name-w': nameWidth ? `${nameWidth}px` : 'minmax(240px, 380px)',
    ...Object.fromEntries(cols.map((c, n) => [`--col-${n}`, `${colWidth(c)}px`])),
  } as CSSProperties;

  const sorted = useMemo(() => {
    if (!sort) return items;
    const c = cols.find((x) => x.id === sort.col);
    const key = (i: Item): string | number => {
      if (!c) return i.name.toLowerCase();
      const v = i.values[c.id];
      if (v === null || v === undefined) return sort.dir === 1 ? '￿' : '';
      if (c.type === 'status' || c.type === 'priority') return c.labels?.findIndex((l) => l.id === v) ?? 0;
      if (c.type === 'timeline') return (v as Timeline).start;
      if (c.type === 'person') return (v as number[]).length;
      if (typeof v === 'number') return v;
      return String(v).toLowerCase();
    };
    return [...items].sort((a, z) => (key(a) < key(z) ? -sort.dir : key(a) > key(z) ? sort.dir : 0));
  }, [items, sort, cols]);

  const dropOn = async (groupId: number, beforeItem: Item | null) => {
    if (drag === null) return;
    const inGroup = data.items.filter((i) => i.group_id === groupId && i.id !== drag && !i.parent_id).sort((a, z) => a.position - z.position);
    let position: number;
    if (!beforeItem) position = (inGroup.at(-1)?.position ?? 0) + 1;
    else {
      const idx = inGroup.findIndex((i) => i.id === beforeItem.id);
      const prev = inGroup[idx - 1];
      position = prev ? (prev.position + beforeItem.position) / 2 : beforeItem.position - 1;
    }
    setDrag(null); setDropTarget(null);
    await b.updateItem(drag, { group_id: groupId, position });
  };

  const shown = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  const kidsOf = useMemo(() => {
    const m = new Map<number, Item[]>();
    for (const i of sorted) if (i.parent_id && shown.has(i.parent_id)) m.set(i.parent_id, [...(m.get(i.parent_id) ?? []), i]);
    if (!sort) for (const list of m.values()) list.sort((a, z) => a.position - z.position);
    return m;
  }, [sorted, shown, sort]);
  const allKids = (id: number) => data.items.filter((x) => x.parent_id === id);

  const renderTask = (i: Item, g: Group, depth: number) => {
    const kids = depth === 0 ? kidsOf.get(i.id) ?? [] : [];
    const total = depth === 0 ? allKids(i.id) : [];
    const doneCount = total.filter((x) => itemState(cols, x).done).length;
    const open = depth === 0 && (expanded[i.id] ?? kids.length > 0);
    const top = depth === 0;
    return (
      <Fragment key={i.id}>
        <div role="row"
          className={`grid-row item ${top ? '' : 'child'} ${selected.includes(i.id) ? 'selected' : ''} ${dropTarget === `i${i.id}` ? 'drop-before' : ''} ${drag === i.id ? 'dragging' : ''}`}
          draggable={!sort && top} onDragStart={(e) => { setDrag(i.id); e.dataTransfer.effectAllowed = 'move'; }}
          onDragEnd={() => { setDrag(null); setDropTarget(null); }}
          onDragOver={(e) => { if (top && drag !== null && drag !== i.id) { e.preventDefault(); e.stopPropagation(); setDropTarget(`i${i.id}`); } }}
          onDrop={(e) => { if (!top) return; e.preventDefault(); e.stopPropagation(); dropOn(g.id, i); }}>
          <span className="gbar" />
          <span className="cell chk"><input type="checkbox" checked={selected.includes(i.id)} onChange={() => toggle(i.id)} aria-label={`Select ${i.name}`} /></span>
          <span className="cell name">
            {top ? (
              <button className={`sub-toggle ${open ? 'open' : ''} ${total.length > 0 ? 'has' : ''}`} aria-expanded={open}
                aria-label={`${open ? 'Hide' : 'Show'} subtasks of ${i.name}`} title={open ? 'Hide subtasks' : 'Show and add subtasks'}
                onClick={() => setExpanded((x) => ({ ...x, [i.id]: !open }))}><Icon name="chevron" size={13} /></button>
            ) : <span className="sub-elbow" aria-hidden="true" />}
            <button className="task-name" onClick={() => openItem(i.id)} title={i.name}>{i.name}</button>
            <button className={`open-btn ${i.update_count ? 'has' : ''}`} onClick={() => openItem(i.id)} aria-label={`Open ${i.name}`} title="Open task">
              <Icon name="chat" size={15} />{i.update_count ? <span>{i.update_count}</span> : null}
            </button>
            {i.repeat && (
              <button className="repeat-chip" onClick={() => openItem(i.id, 'info')} aria-label={`${i.name} repeats ${REPEATS.find((r) => r.id === i.repeat)?.label.toLowerCase()}`} title="Repeats: the next one is made when this is done">
                ↻ {REPEATS.find((r) => r.id === i.repeat)?.short}
              </button>
            )}
            {(() => {
              const cc = clinicCount(i);
              if (!cc) return i.per_clinic ? (
                <button className="repeat-chip clinic-chip" onClick={() => openItem(i.id, 'info')} aria-label={`${i.name} is tracked at each clinic`} title="Tracked at each clinic on the Rollout tab">
                  Each clinic
                </button>
              ) : null;
              const pct = cc.total ? Math.round((cc.done / cc.total) * 100) : 0;
              return (
                <button className="repeat-chip clinic-chip clinic-count" onClick={() => openItem(i.id, 'info')}
                  aria-label={`${i.name} is tracked at each clinic: ${cc.done} of ${cc.total} clinics done`}
                  title={`${cc.done} of ${cc.total} clinics done${cc.regions ? `\n${cc.regions}` : ''}\nMark clinics done on the Rollout tab`}>
                  <span className="cc-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                  {cc.done}/{cc.total} clinics
                </button>
              );
            })()}
            {waiting(i) > 0 && (
              <button className="dep-chip" onClick={() => openItem(i.id, 'info')} aria-label={`${i.name} waits on ${waiting(i)} ${waiting(i) === 1 ? 'step' : 'steps'}`} title="Waits on steps that are not done yet">
                <Icon name="link" size={13} />Waits on {waiting(i)}
              </button>
            )}
            {total.length > 0 && (
              <button className={`sub-chip ${doneCount === total.length ? 'all' : ''}`} onClick={() => setExpanded((x) => ({ ...x, [i.id]: !open }))}
                aria-label={`${doneCount} of ${total.length} subtasks done in ${i.name}`} title="Subtasks">
                <Icon name="check" size={13} />{doneCount}/{total.length}
              </button>
            )}
          </span>
          {cols.map((c) => (
            <span key={c.id} className={`cell t-${c.type}`}>
              <Cell col={c} value={i.values[c.id] ?? null} onChange={(v) => b.updateItem(i.id, { values: { [c.id]: v } })}
                onEditColumn={(nc) => b.setColumns(cols.map((x) => (x.id === nc.id ? nc : x)))} />
            </span>
          ))}
          <span className="cell" />
        </div>
        {open && kids.map((k) => renderTask(k, g, 1))}
        {open && user.role !== 'viewer' && <AddSubtaskRow parent={i} onAdd={(name) => b.addItem(g.id, name, undefined, false, i.id)} />}
      </Fragment>
    );
  };

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="table-view" style={style} ref={table}>
      {focused && items.length === 0 && !onlyGroups && <p className="muted page-pad">No tasks match. Clear &quot;Showing&quot; above to see every task.</p>}
      {data.groups.map((g) => {
        const all = sorted.filter((i) => i.group_id === g.id);
        // Subtasks sit under their parent; one whose parent is filtered out shows on its own.
        const rows = all.filter((i) => !i.parent_id || !shown.has(i.parent_id));
        // Narrowed from the Overview: show only the phase asked for, or the phases with matching tasks.
        if (onlyGroups ? !onlyGroups.includes(g.id) : focused && rows.length === 0) return null;
        const ordered = sort ? rows : [...rows].sort((a, z) => a.position - z.position);
        const isCollapsed = collapsed[g.id];
        const allSel = ordered.length > 0 && ordered.every((i) => selected.includes(i.id));
        return (
          <section key={g.id} id={`group-${g.id}`} className="group" style={{ '--gc': g.color } as CSSProperties}
            onDragOver={(e) => { if (drag !== null) { e.preventDefault(); } }}
            onDrop={(e) => { e.preventDefault(); if (dropTarget === `g${g.id}`) dropOn(g.id, null); }}>
            <GroupHeader g={g} b={b} count={all.length} collapsed={!!isCollapsed} onToggle={() => setCollapsed({ ...collapsed, [g.id]: !isCollapsed })} />
            {isCollapsed ? <CollapsedSummary cols={cols} rows={all} /> : (
              <div className="grid-table" role="table" aria-label={g.title}>
                <div className="grid-row head" role="row">
                  <span className="gbar" />
                  <span className="cell chk"><input type="checkbox" checked={allSel} onChange={() => setSelected(allSel ? selected.filter((id) => !ordered.some((i) => i.id === id)) : [...new Set([...selected, ...ordered.map((i) => i.id)])])} aria-label="Select all" /></span>
                  <span className="cell name-head">
                    <button className="sort-btn" onClick={() => setSort(sort?.col === '__name' ? (sort.dir === 1 ? { col: '__name', dir: -1 } : null) : { col: '__name', dir: 1 })}>
                      Task{sort?.col === '__name' && (sort.dir === 1 ? ' ↑' : ' ↓')}
                    </button>
                    <ColumnResizer label="the Task column" name="--name-w" box={table} texts=".task-name" pad={46} min={160} width={nameWidth} save={setNameWidth} />
                  </span>
                  {cols.map((c, n) => <ColumnHeader key={c.id} col={c} n={n} table={table} b={b} sort={sort} setSort={setSort} />)}
                  <span className="cell add-col"><AddColumn b={b} /></span>
                </div>
                {ordered.map((i) => renderTask(i, g, 0))}
                <AddItemRow onAdd={(name) => b.addItem(g.id, name)} onDragOver={() => drag !== null && setDropTarget(`g${g.id}`)} highlight={dropTarget === `g${g.id}`} />
                <SummaryRow cols={cols} rows={all} />
              </div>
            )}
          </section>
        );
      })}
      <button className="btn ghost add-group" onClick={() => b.addGroup()}><Icon name="plus" />Add new phase</button>
      {selected.length > 0 && (
        <div className="bulk-bar" role="toolbar">
          <span className="bulk-count">{selected.length}</span><span>{selected.length === 1 ? 'task' : 'tasks'} selected</span>
          <select value="" onChange={(e) => { if (e.target.value) { b.moveItems(selected, Number(e.target.value)); setSelected([]); } }} aria-label="Move to phase">
            <option value="">Move to phase…</option>
            {data.groups.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
          {user.role !== 'viewer' && cols.some((c) => c.type === 'person') && <button className="btn" onClick={() => setAssignDlg(true)}><Icon name="person" size={15} />Assign to…</button>}
          {(data.board.overview.scope || data.board.overview.locations.length > 0) && (
            <button className="btn" onClick={() => setClinicDlg(true)}>Track at each clinic…</button>
          )}
          {(selected.length <= BULK_DELETE_LIMIT || canManageProject(user, data.board.overview?.owner_id)) && <button className="btn danger" onClick={async () => { if (await askConfirm({ title: 'Delete tasks', message: `Delete ${selected.length} ${selected.length === 1 ? 'task' : 'tasks'}? They go to the trash, where an admin can restore them for 30 days.` })) { b.deleteItems(selected); setSelected([]); } }}><Icon name="trash" />Delete</button>}
          <button className="icon-btn" onClick={() => setSelected([])} aria-label="Clear selection"><Icon name="x" /></button>
        </div>
      )}
      {assignDlg && <BulkAssignDialog b={b} ids={selected} onClose={() => setAssignDlg(false)} onDone={() => { setAssignDlg(false); setSelected([]); }} />}
      {clinicDlg && <BulkClinicDialog b={b} ids={selected} onClose={() => setClinicDlg(false)} onDone={() => { setClinicDlg(false); setSelected([]); }} />}
    </div>
  );
}

/** Puts one or more people on every ticked task. */
function BulkAssignDialog({ b, ids, onClose, onDone }: { b: ViewProps['b']; ids: number[]; onClose: () => void; onDone: () => void }) {
  const { users } = useApp();
  const personCols = b.data!.board.columns.filter((c) => c.type === 'person');
  const [colId, setColId] = useState(personCols[0].id);
  const [picked, setPicked] = useState<number[]>([]);
  const [replace, setReplace] = useState(false);
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const count = `${ids.length} ${ids.length === 1 ? 'task' : 'tasks'}`;
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const apply = async () => {
    setBusy(true);
    const r = await b.assignItems(ids, colId, picked, replace);
    setBusy(false);
    if (!r) return;
    const names = picked.map((id) => users.find((u) => u.id === id)?.name).join(', ');
    toast(r.changed ? `${r.changed} ${r.changed === 1 ? 'task' : 'tasks'} assigned to ${names}` : `${names} already had ${ids.length === 1 ? 'this task' : 'these tasks'}`);
    onDone();
  };
  return (
    <Modal title={`Assign ${count}`} onClose={onClose}>
      <div className="bulk-assign">
        <p className="muted small">Everyone you pick shares each ticked task. Subtasks change only if you ticked them too.</p>
        {personCols.length > 1 && <label className="row gap small">Column
          <select value={colId} onChange={(e) => setColId(e.target.value)}>{personCols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
        </label>}
        <div className="person-picker">
          <input autoFocus placeholder="Search people" aria-label="Search people" value={find} onChange={(e) => setFind(e.target.value)} />
          <div className="person-picker bulk-people">
            {users.filter((u) => `${u.name} ${u.department}`.toLowerCase().includes(find.trim().toLowerCase())).map((u) => (
              <button key={u.id} type="button" className={picked.includes(u.id) ? 'on' : ''} aria-pressed={picked.includes(u.id)} onClick={() => toggle(u.id)}>
                <Avatar user={u} size={24} /><span>{u.name}{u.department && <span className="muted small"> · {u.department}</span>}</span>{picked.includes(u.id) && <Icon name="check" size={14} />}
              </button>
            ))}
          </div>
        </div>
        <div className="seg small" role="group" aria-label="People already on these tasks">
          <button type="button" className={!replace ? 'on' : ''} aria-pressed={!replace} onClick={() => setReplace(false)}>Add to who is there</button>
          <button type="button" className={replace ? 'on' : ''} aria-pressed={replace} onClick={() => setReplace(true)}>Replace who is there</button>
        </div>
        <div className="row gap"><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy || !picked.length} onClick={apply}>{busy ? 'Assigning…' : `Assign ${count}`}</button></div>
      </div>
    </Modal>
  );
}

/** Sets "Track at each clinic", and which clinics, on many tasks at once (for example a whole phase). */
function BulkClinicDialog({ b, ids, onClose, onDone }: { b: ViewProps['b']; ids: number[]; onClose: () => void; onDone: () => void }) {
  const { locations: all } = useApp();
  const projectClinics = b.data!.board.overview.locations;
  const regionOf = new Map(all.map((l) => [l.name, l.region || 'Other']));
  const regions = [...new Set(projectClinics.map((l) => regionOf.get(l) || 'Other'))];
  const [mode, setMode] = useState<'all' | 'regions' | 'clinics'>('all');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const toggle = (v: string, on: boolean) => setPicked((p) => (on ? [...p, v] : p.filter((x) => x !== v)));
  const choose = (m: typeof mode) => { setMode(m); setPicked([]); };
  // Subtasks follow their main task, so only main tasks need the setting. A selected subtask
  // that has its own setting has it cleared, so it follows its main task again.
  const items = b.data!.items;
  const underSelected = (id: number) => { const i = items.find((x) => x.id === id); return !!(i?.parent_id && ids.includes(i.parent_id)); };
  const targets = ids.filter((id) => !underSelected(id));
  const overrides = ids.filter((id) => underSelected(id) && items.find((x) => x.id === id)?.per_clinic);
  const apply = async (on: boolean) => {
    setBusy(true);
    const scope = !on || mode === 'all' || !picked.length ? null : mode === 'regions' ? { regions: picked, locations: [] } : { regions: [], locations: picked };
    for (const id of targets) await b.updateItem(id, on ? { per_clinic: true, clinic_scope: scope } : { per_clinic: false, clinic_scope: null });
    for (const id of overrides) await b.updateItem(id, { per_clinic: false, clinic_scope: null });
    setBusy(false);
    onDone();
  };
  return (
    <Modal title={`Track ${targets.length} ${targets.length === 1 ? 'task' : 'tasks'} at each clinic`} onClose={onClose}>
      <div className="clinic-task">
        <p className="muted small">These tasks show on the Rollout tab, with a cell for each clinic they are for. Their subtasks come along.</p>
        <div className="seg small" role="group" aria-label="Tasks are for">
          {([['all', 'All project clinics'], ['regions', 'Some regions'], ['clinics', 'Some clinics']] as const).map(([id, label]) => (
            <button key={id} type="button" className={mode === id ? 'on' : ''} aria-pressed={mode === id} onClick={() => choose(id)}>{label}</button>
          ))}
        </div>
        {mode !== 'all' && <div className="clinic-task-list">
          {(mode === 'regions' ? regions : projectClinics).map((v) => <label key={v} className="row gap-s small"><input type="checkbox" checked={picked.includes(v)} onChange={(e) => toggle(v, e.target.checked)} />{v}</label>)}
        </div>}
        <div className="row gap">
          <button className="btn primary" disabled={busy || (mode !== 'all' && !picked.length)} onClick={() => apply(true)}>{busy ? 'Saving…' : 'Apply'}</button>
          <button className="btn ghost" disabled={busy} onClick={() => apply(false)}>Stop tracking these at clinics</button>
        </div>
      </div>
    </Modal>
  );
}

function GroupHeader({ g, b, count, collapsed, onToggle }: { g: Group; b: ViewProps['b']; count: number; collapsed: boolean; onToggle: () => void }) {
  const { user: me } = useApp();
  const manage = canManageProject(me, b.data?.board.overview?.owner_id);
  const [el, setEl] = useState<HTMLElement | null>(null);
  return (
    <div className="group-head">
      <button className="icon-btn" onClick={onToggle} aria-label={collapsed ? 'Expand phase' : 'Collapse phase'} style={{ color: g.color }}>
        <Icon name={collapsed ? 'chevron' : 'down'} />
      </button>
      <h3 style={{ color: g.color }}><InlineText value={g.title} onSave={(title) => b.updateGroup(g.id, { title })} /></h3>
      <span className="muted small">{count} {count === 1 ? 'task' : 'tasks'}</span>
      <PhaseOwner g={g} b={b} />
      <button className="icon-btn group-menu" onClick={(e) => setEl(e.currentTarget)} aria-label="Group menu"><Icon name="dots" /></button>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={220}>
          <div className="menu">
            <div className="swatches">
              {PALETTE.map((c) => <button key={c} style={{ background: c }} aria-label={`Color ${c}`} onClick={() => { b.updateGroup(g.id, { color: c }); setEl(null); }} />)}
            </div>
            {manage && <><hr />
            <button className="danger" onClick={async () => { setEl(null); if (await askConfirm({ title: 'Delete phase', message: `Delete phase "${g.title}" and its ${count} ${count === 1 ? 'task' : 'tasks'}? It goes to the trash, where an admin can restore it for 30 days.` })) b.deleteGroup(g.id); }}><Icon name="trash" />Delete phase</button></>}
          </div>
        </Popover>
      )}
    </div>
  );
}

/** Who owns this phase: shown beside the phase name, and picked from the list of people. */
function PhaseOwner({ g, b }: { g: Group; b: ViewProps['b'] }) {
  const { users, userById, user } = useApp();
  const owner = g.owner_id ? userById.get(g.owner_id) : undefined;
  const [el, setEl] = useState<HTMLElement | null>(null);
  const readOnly = user.role === 'viewer';
  return (
    <>
      <button className={`phase-owner ${owner ? '' : 'empty'}`} disabled={readOnly} onClick={(e) => setEl(e.currentTarget)}
        aria-label={owner ? `${g.title} is owned by ${owner.name}` : `Set an owner for ${g.title}`} title="Phase owner">
        {owner ? <><Avatar user={owner} size={20} /><span>{owner.name}</span></> : !readOnly && <span>+ Phase owner</span>}
      </button>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={240}>
          <div className="menu">
            <p className="muted small" style={{ margin: '4px 8px' }}>Who answers for this phase</p>
            {owner && <button onClick={() => { b.updateGroup(g.id, { owner_id: null }); setEl(null); }}>No owner</button>}
            {users.map((u) => <button key={u.id} onClick={() => { b.updateGroup(g.id, { owner_id: u.id }); setEl(null); }}><Avatar user={u} size={20} />{u.name}</button>)}
          </div>
        </Popover>
      )}
    </>
  );
}

function ColumnHeader({ col, n, table, b, sort, setSort }: { col: Column; n: number; table: RefObject<HTMLDivElement | null>; b: ViewProps['b']; sort: Sort; setSort: (s: Sort) => void }) {
  const { user: me } = useApp();
  const manage = canManageProject(me, b.data?.board.overview?.owner_id);
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [labels, setLabels] = useState(false);
  const cols = b.data!.board.columns;
  const save = (nc: Column) => b.setColumns(cols.map((x) => (x.id === nc.id ? nc : x)));
  const move = (d: -1 | 1) => {
    const i = cols.findIndex((x) => x.id === col.id);
    const j = i + d;
    if (j < 0 || j >= cols.length) return;
    const next = [...cols];
    [next[i], next[j]] = [next[j], next[i]];
    b.setColumns(next);
  };
  // Drag a header onto another to put the column there.
  const [over, setOver] = useState(false);
  const drop = (fromId: string) => {
    const from = cols.findIndex((x) => x.id === fromId), to = cols.findIndex((x) => x.id === col.id);
    if (from < 0 || from === to) return;
    const next = [...cols];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    b.setColumns(next);
  };
  return (
    <span className={`cell col-head${over ? ' drop-target' : ''}`} draggable title="Drag to move this column"
      onDragStart={(e) => { e.dataTransfer.setData('application/x-column', col.id); e.dataTransfer.effectAllowed = 'move'; }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-column')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const id = e.dataTransfer.getData('application/x-column'); if (id) drop(id); }}>
      <InlineText value={col.title} onSave={(title) => { if (title !== col.title) save({ ...col, title }); }} />
      {sort?.col === col.id && <span className="muted">{sort.dir === 1 ? '↑' : '↓'}</span>}
      <button className="icon-btn col-menu" onClick={(e) => setEl(e.currentTarget)} aria-label={`${col.title} column menu`}><Icon name="dots" size={14} /></button>
      {me.role !== 'viewer' && <ColumnResizer label={`the ${col.title} column`} name={`--col-${n}`} box={table} max={MAX_COLUMN_WIDTH} width={col.width ?? null}
        texts={`.grid-row.item > .cell:nth-child(${n + 4}) :is(.cell-text, .cell-status)`} save={(w) => save({ ...col, width: w ?? undefined })} />}
      {el && (
        <Popover anchor={el} onClose={() => { setEl(null); setLabels(false); }} width={labels ? 300 : 210}>
          {labels ? <LabelEditor col={col} onSave={(nc) => { save(nc); setEl(null); setLabels(false); }} /> : (
            <div className="menu">
              <button onClick={() => { setSort({ col: col.id, dir: 1 }); setEl(null); }}><Icon name="sort" />Sort ascending</button>
              <button onClick={() => { setSort({ col: col.id, dir: -1 }); setEl(null); }}><Icon name="sort" />Sort descending</button>
              {sort && <button onClick={() => { setSort(null); setEl(null); }}><Icon name="x" />Clear sort</button>}
              <hr />
              {col.labels && <button onClick={() => setLabels(true)}><Icon name="filter" />Edit labels</button>}
              {col.type === 'numbers' && (
                <label className="menu-field">Unit<select value={col.unit ?? ''} onChange={(e) => save({ ...col, unit: e.target.value || undefined })}>
                  {['', '$', '€', '£', '%', 'h', 'pts'].map((u) => <option key={u} value={u}>{u || 'None'}</option>)}
                </select></label>
              )}
              {col.type === 'date' && cols.filter((x) => x.type === 'date').length > 1 && (
                <label className="menu-field" title="Overdue counts, workload and on-time scores use this column">
                  <input type="checkbox" checked={dueColumn(cols)?.id === col.id} onChange={(e) => b.setColumns(cols.map((x) => (x.type !== 'date' ? x : x.id === col.id ? { ...x, role: e.target.checked ? 'due' as const : undefined } : e.target.checked ? { ...x, role: undefined } : x)))} />Due date for reports
                </label>
              )}
              <label className="menu-field">Width<input type="range" min={80} max={MAX_COLUMN_WIDTH} step={10} value={colWidth(col)} onChange={(e) => save({ ...col, width: Number(e.target.value) })} /></label>
              <button onClick={() => move(-1)}><Icon name="chevron" className="flip" />Move left</button>
              <button onClick={() => move(1)}><Icon name="chevron" />Move right</button>
              {manage && <><hr />
              <button className="danger" onClick={async () => { setEl(null); if (await askConfirm({ title: 'Delete column', message: `Delete column "${col.title}"? Its values are removed from every task, and this can't be undone.` })) b.setColumns(cols.filter((x) => x.id !== col.id)); }}><Icon name="trash" />Delete column</button></>}
            </div>
          )}
        </Popover>
      )}
    </span>
  );
}

export function AddColumn({ b }: { b: ViewProps['b'] }) {
  const { statusLabels, priorityLabels } = useApp();
  const [el, setEl] = useState<HTMLElement | null>(null);
  return (
    <>
      <button className="icon-btn" onClick={(e) => setEl(e.currentTarget)} aria-label="Add column" title="Add column"><Icon name="plus" /></button>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={260} align="end">
          <div className="menu type-menu">
            {COLUMN_TYPES.map((t) => (
              <button key={t.type} onClick={() => { b.setColumns([...b.data!.board.columns, newColumn(t.type, { status: statusLabels, priority: priorityLabels })]); setEl(null); }}>
                <span className={`type-dot t-${t.type}`} /><span><strong>{t.name}</strong><span className="muted small block">{t.hint}</span></span>
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

function AddItemRow({ onAdd, onDragOver, highlight }: { onAdd: (name: string) => void; onDragOver: () => void; highlight: boolean }) {
  const [v, setV] = useState('');
  return (
    <div className={`grid-row add-row ${highlight ? 'drop-before' : ''}`} onDragOver={onDragOver}>
      <span className="gbar faded" /><span className="cell chk" />
      <span className="cell name">
        <input placeholder="+ Add task" value={v} onChange={(e) => setV(e.target.value)} aria-label="Add task"
          onKeyDown={(e) => { if (e.key === 'Enter' && v.trim()) { onAdd(v.trim()); setV(''); } }}
          onBlur={() => { if (v.trim()) { onAdd(v.trim()); setV(''); } }} />
      </span>
    </div>
  );
}

export function Distribution({ col, rows }: { col: Column; rows: Item[] }) {
  const counts = new Map<string, number>();
  for (const r of rows) { const v = r.values[col.id]; const k = typeof v === 'string' && col.labels?.some((l) => l.id === v) ? v : '__empty'; counts.set(k, (counts.get(k) ?? 0) + 1); }
  const total = rows.length || 1;
  const parts = [...(col.labels ?? []), { id: '__empty', label: 'Empty', color: '#d5dae1' }].filter((l) => counts.get(l.id));
  return (
    <span className="dist" title={parts.map((p) => `${p.label}: ${counts.get(p.id)}`).join(', ')}>
      {parts.map((p) => <span key={p.id} style={{ width: `${((counts.get(p.id) ?? 0) / total) * 100}%`, background: p.color }} />)}
    </span>
  );
}

function summary(c: Column, rows: Item[]) {
  if (!rows.length) return null;
  if (c.type === 'status' || c.type === 'priority') return <Distribution col={c} rows={rows} />;
  if (c.type === 'numbers') {
    const nums = rows.map((r) => r.values[c.id]).filter((v): v is number => typeof v === 'number');
    return nums.length ? <span className="sum"><strong>{fmtNumber(nums.reduce((a, n) => a + n, 0), c.unit)}</strong><span className="muted small"> sum</span></span> : null;
  }
  if (c.type === 'date') {
    const ds = rows.map((r) => r.values[c.id]).filter((v): v is string => typeof v === 'string').sort();
    return ds.length ? <span className="range-pill">{shortDate(ds[0])}{ds.length > 1 && ds.at(-1) !== ds[0] ? ` – ${shortDate(ds.at(-1)!)}` : ''}</span> : null;
  }
  if (c.type === 'timeline') {
    const ts = rows.map((r) => r.values[c.id] as Timeline | null).filter(Boolean) as Timeline[];
    if (!ts.length) return null;
    const s = ts.map((t) => t.start).sort()[0]; const e = ts.map((t) => t.end).sort().at(-1)!;
    return <span className="range-pill">{shortDate(s)} – {shortDate(e)}</span>;
  }
  if (c.type === 'person') return <AvatarStack ids={[...new Set(rows.flatMap((r) => (r.values[c.id] as number[] | null) ?? []))]} size={22} />;
  if (c.type === 'checkbox') return <span className="muted small">{rows.filter((r) => r.values[c.id]).length}/{rows.length}</span>;
  return null;
}

function SummaryRow({ cols, rows }: { cols: Column[]; rows: Item[] }) {
  return (
    <div className="grid-row summary" role="row">
      <span /><span /><span className="cell" />
      {cols.map((c) => <span key={c.id} className="cell">{summary(c, rows)}</span>)}
      <span />
    </div>
  );
}

function CollapsedSummary({ cols, rows }: { cols: Column[]; rows: Item[] }) {
  const status = cols.find((c) => c.type === 'status');
  return (
    <div className="collapsed-sum">
      {status && rows.length > 0 && <Distribution col={status} rows={rows} />}
      {status?.labels?.filter((l) => l.done).map((l) => {
        const n = rows.filter((r) => r.values[status.id] === l.id).length;
        return <span key={l.id} className="pill tiny" style={{ background: l.color, color: onColor(l.color) }}>{n} {l.label.toLowerCase()}</span>;
      })}
    </div>
  );
}

/** The input under a task's subtasks that adds one more. */
function AddSubtaskRow({ parent, onAdd }: { parent: Item; onAdd: (name: string) => void }) {
  const [v, setV] = useState('');
  const add = () => { if (v.trim()) { onAdd(v.trim()); setV(''); } };
  return (
    <div className="grid-row add-row child" role="row">
      <span className="gbar faded" /><span className="cell chk" />
      <span className="cell name">
        <span className="sub-elbow" aria-hidden="true" />
        <input placeholder="+ Add subtask" value={v} onChange={(e) => setV(e.target.value)} aria-label={`Add subtask to ${parent.name}`}
          onKeyDown={(e) => { if (e.key === 'Enter') add(); }} onBlur={add} />
      </span>
    </div>
  );
}
