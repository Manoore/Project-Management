'use client';
import { askConfirm, askText } from '../dialogs';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import type { Column, Item } from '@/lib/types';
import { api, attempt, toast } from '../api';
import { Icon } from '../Icon';
import { Popover } from '../Popover';
import { Avatar, InlineText, LabelPill } from '../cells';
import { useApp } from '../Shell';
import { useBoard, type BoardApi } from './useBoard';
import { TableView } from './TableView';
import { KanbanView } from './KanbanView';
import { CalendarView } from './CalendarView';
import { TimelineView } from './TimelineView';
import { ItemPanel } from './ItemPanel';
import { AutomationsDialog } from './Automations';
import { ProjectOverview } from './ProjectOverview';
import { RolloutView } from './RolloutView';
import { HoursPrompt } from '../HoursPrompt';
import { hoursColumns } from '@/lib/health';
import { focusLabel, focusPhase, matchesFocus, parseFocus, type Focus } from '@/lib/focus';

const VIEWS = [
  { id: 'overview', name: 'Overview', icon: 'flag' },
  { id: 'table', name: 'Table', icon: 'table' },
  { id: 'kanban', name: 'Kanban', icon: 'kanban' },
  { id: 'calendar', name: 'Calendar', icon: 'calendar' },
  { id: 'timeline', name: 'Timeline', icon: 'timeline' },
  { id: 'rollout', name: 'Rollout', icon: 'target' },
] as const;
export type ViewId = (typeof VIEWS)[number]['id'];

export interface ViewProps {
  b: BoardApi; items: Item[]; openItem: (id: number, tab?: string) => void;
  /** When the view is narrowed to some tasks: the phases to show (null: those with matching tasks). */
  onlyGroups?: number[] | null;
  focused?: boolean;
}

export function BoardView({ id }: { id: number }) {
  const b = useBoard(id);
  const router = useRouter();
  const params = useSearchParams();
  const { reload, users, user } = useApp();
  const view = (params.get('view') as ViewId) || 'table';
  const openId = Number(params.get('item')) || null;
  const [search, setSearch] = useState('');
  const [people, setPeople] = useState<number[]>([]);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [personEl, setPersonEl] = useState<HTMLElement | null>(null);
  const [filterEl, setFilterEl] = useState<HTMLElement | null>(null);
  const [menuEl, setMenuEl] = useState<HTMLElement | null>(null);
  const [showAuto, setShowAuto] = useState(false);

  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params.toString());
    if (v === null) p.delete(k); else p.set(k, v);
    router.replace(`?${p.toString()}`, { scroll: false });
  };

  useEffect(() => { setSearch(''); setPeople([]); setStatusFilter([]); }, [id]);

  // A number clicked on the Overview narrows the task views to the tasks behind it (?only=<focus>).
  const focus = parseFocus(params.get('only'));
  // From My projects: only the tasks assigned to the person looking.
  const mineOnly = params.get('mine') === '1';
  const openFocus = (f: Focus) => {
    const p = new URLSearchParams(params.toString());
    p.delete('view'); p.set('only', f);
    router.replace(`?${p.toString()}`, { scroll: false });
  };

  const data = b.data;
  const statusCol = data?.board.columns.find((c) => c.type === 'status');
  const filtered = useMemo(() => {
    if (!data) return [];
    const s = search.trim().toLowerCase();
    const personCols = data.board.columns.filter((c) => c.type === 'person');
    return data.items.filter((i) => {
      if (focus && !matchesFocus(focus, data.board.columns, i)) return false;
      if (mineOnly && !personCols.some((c) => ((i.values[c.id] as number[] | null) ?? []).includes(user.id))) return false;
      if (s && !i.name.toLowerCase().includes(s) && !data.board.columns.some((c) => c.type === 'text' && String(i.values[c.id] ?? '').toLowerCase().includes(s))) return false;
      if (people.length && !personCols.some((c) => ((i.values[c.id] as number[] | null) ?? []).some((u) => people.includes(u)))) return false;
      if (statusFilter.length && statusCol && !statusFilter.includes(String(i.values[statusCol.id] ?? '__empty'))) return false;
      return true;
    });
  }, [data, search, people, statusFilter, statusCol, focus, mineOnly, user.id]);

  if (b.error) return <div className="page-pad"><h2>Board unavailable</h2><p className="muted">{b.error}</p></div>;
  if (!data) return <div className="center-screen"><div className="spinner" /></div>;

  const openItem = (itemId: number, tab?: string) => {
    const p = new URLSearchParams(params.toString());
    p.set('item', String(itemId));
    if (tab) p.set('tab', tab); else p.delete('tab');
    router.replace(`?${p.toString()}`, { scroll: false });
  };
  const deleteBoard = async () => {
    setMenuEl(null);
    if (!await askConfirm({ title: 'Delete project', message: `Delete project "${data.board.name}" with all its tasks, phases and measures? This cannot be undone.` })) return;
    if (await attempt(api(`/boards/${id}`, 'DELETE'))) { await reload(); router.push('/'); }
  };
  const newItem = async () => {
    const g = data.groups[0];
    if (!g) return;
    const item = await b.addItem(g.id, 'New task', undefined, true);
    if (item) openItem(item.id);
  };
  const activeFilters = people.length + statusFilter.length;
  const phaseId = focusPhase(focus);
  const vp: ViewProps = { b, items: filtered, openItem, focused: !!focus || mineOnly, onlyGroups: phaseId !== null ? [phaseId] : null };

  return (
    <div className="board">
      <header className="board-head">
        <div className="board-title-row">
          <h1><InlineText value={data.board.name} onSave={async (name) => { await b.saveBoard({ name }); reload(); }} /></h1>
          <div className="row gap">
            <WatchButton boardId={id} watchers={data.watchers ?? []} />
            {user.role === 'admin' && <button className="btn" onClick={() => setShowAuto(true)}><Icon name="bolt" />Automate{data.automations.length ? ` / ${data.automations.length}` : ''}</button>}
            <button className="icon-btn" onClick={(e) => setMenuEl(e.currentTarget)} aria-label="Board menu"><Icon name="dots" /></button>
          </div>
        </div>
        <InlineText className="board-desc" value={data.board.description} placeholder="Add a project description" onSave={(description) => b.saveBoard({ description })} />
        <div className="tabs" role="tablist">
          {VIEWS.map((v) => (
            <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'tab active' : 'tab'} onClick={() => setParam('view', v.id === 'table' ? null : v.id)}>
              <Icon name={v.icon} size={15} />{v.name}
            </button>
          ))}
        </div>
        {view !== 'overview' && <div className="toolbar">
          <button className="btn primary" onClick={newItem}><Icon name="plus" />New task</button>
          <div className="search"><Icon name="search" size={15} /><input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search tasks" /></div>
          <button className={`btn ghost ${people.length ? 'on' : ''}`} onClick={(e) => setPersonEl(e.currentTarget)}><Icon name="person" />Person{people.length ? ` (${people.length})` : ''}</button>
          {statusCol && <button className={`btn ghost ${statusFilter.length ? 'on' : ''}`} onClick={(e) => setFilterEl(e.currentTarget)}><Icon name="filter" />Filter{statusFilter.length ? ` (${statusFilter.length})` : ''}</button>}
          {(focus || mineOnly) && <span className="focus-chip">Showing: {focus ? focusLabel(focus, data.groups.find((g) => g.id === phaseId)?.title) : 'Tasks'}{mineOnly ? ' assigned to me' : ''}
            <button onClick={() => { const p = new URLSearchParams(params.toString()); p.delete('only'); p.delete('mine'); router.replace(`?${p.toString()}`, { scroll: false }); }} aria-label="Show all tasks" title="Show all tasks"><Icon name="x" size={13} /></button></span>}
          {activeFilters > 0 && <button className="link-btn" onClick={() => { setPeople([]); setStatusFilter([]); }}>Clear filters</button>}
          <span className="muted small push">{filtered.length} of {data.items.length} items</span>
        </div>}
      </header>
      {personEl && (
        <Popover anchor={personEl} onClose={() => setPersonEl(null)} width={240}>
          <div className="person-picker">
            <p className="muted small">Show tasks assigned to</p>
            {users.map((u) => (
              <button key={u.id} className={people.includes(u.id) ? 'on' : ''} onClick={() => setPeople(people.includes(u.id) ? people.filter((x) => x !== u.id) : [...people, u.id])}>
                <Avatar user={u} size={24} /><span>{u.name}</span>{people.includes(u.id) && <Icon name="check" size={14} />}
              </button>
            ))}
          </div>
        </Popover>
      )}
      {filterEl && statusCol && (
        <Popover anchor={filterEl} onClose={() => setFilterEl(null)} width={240}>
          <div className="filter-list">
            <p className="muted small">{statusCol.title} is</p>
            {[...(statusCol.labels ?? []), { id: '__empty', label: 'Empty', color: '#d5dae1' }].map((l) => (
              <label key={l.id}>
                <input type="checkbox" checked={statusFilter.includes(l.id)} onChange={() => setStatusFilter(statusFilter.includes(l.id) ? statusFilter.filter((x) => x !== l.id) : [...statusFilter, l.id])} />
                <LabelPill label={l} />
              </label>
            ))}
          </div>
        </Popover>
      )}
      {menuEl && (
        <Popover anchor={menuEl} onClose={() => setMenuEl(null)} width={200} align="end">
          <div className="menu">
            <button onClick={() => { setMenuEl(null); b.addGroup(true); }}><Icon name="plus" />Add phase</button>
            <button onClick={() => { setMenuEl(null); exportCsv(data.board.columns, data.items, data.board.name, users); }}><Icon name="table" />Export CSV</button>
            <hr />
            <button className="danger" onClick={deleteBoard}><Icon name="trash" />Delete project</button>
          </div>
        </Popover>
      )}
      <div className="board-body">
        {view === 'overview' && <ProjectOverview b={b} readOnly={user.role === 'viewer'} onDelete={deleteBoard} onFocus={openFocus} />}
        {view === 'table' && <TableView {...vp} />}
        {view === 'kanban' && <KanbanView {...vp} />}
        {view === 'calendar' && <CalendarView {...vp} />}
        {view === 'timeline' && <TimelineView {...vp} />}
        {view === 'rollout' && <RolloutView {...vp} />}
      </div>
      {openId && data.items.some((i) => i.id === openId) && <ItemPanel key={openId} b={b} itemId={openId} initialTab={params.get('tab')} openItem={openItem} onClose={() => {
        const p = new URLSearchParams(params.toString());
        p.delete('item'); p.delete('tab');
        router.replace(`?${p.toString()}`, { scroll: false });
      }} />}
      {b.askHours && <ActualHoursDialog b={b} itemId={b.askHours} />}
      {showAuto && user.role === 'admin' && <AutomationsDialog b={b} onClose={() => setShowAuto(false)} />}
    </div>
  );
}

function ActualHoursDialog({ b, itemId }: { b: BoardApi; itemId: number }) {
  const item = b.data?.items.find((i) => i.id === itemId);
  const cols = hoursColumns(b.data?.board.columns ?? []);
  if (!item || !cols.actual) return null;
  const actual = cols.actual;
  return <HoursPrompt name={item.name} planned={cols.estimate ? item.values[cols.estimate.id] : null}
    onSave={(n) => b.updateItem(itemId, { values: { [actual.id]: n } })} onClose={() => b.setAskHours(null)} />;
}

function exportCsv(columns: Column[], items: Item[], name: string, users: { id: number; name: string }[]) {
  const um = new Map(users.map((u) => [u.id, u.name]));
  const cell = (c: Column, v: unknown): string => {
    if (v === null || v === undefined) return '';
    if (c.type === 'status' || c.type === 'priority') return c.labels?.find((l) => l.id === v)?.label ?? '';
    if (c.type === 'person') return (v as number[]).map((id) => um.get(id) ?? '').join('; ');
    if (c.type === 'timeline') { const t = v as { start: string; end: string }; return `${t.start} - ${t.end}`; }
    return String(v);
  };
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const rows = [['Name', ...columns.map((c) => c.title)], ...items.map((i) => [i.name, ...columns.map((c) => cell(c, i.values[c.id]))])];
  const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^\w -]/g, '')}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Follow a project without owning it: it stays on My projects and its updates come to you. */
function WatchButton({ boardId, watchers }: { boardId: number; watchers: number[] }) {
  const { user, users } = useApp();
  const [list, setList] = useState(watchers);
  useEffect(() => setList(watchers), [watchers]);
  const [busy, setBusy] = useState(false);
  const on = list.includes(user.id);
  const names = list.map((u) => (u === user.id ? 'You' : users.find((x) => x.id === u)?.name)).filter(Boolean).join(', ');
  const toggle = async () => {
    setBusy(true);
    if (await attempt(api(`/boards/${boardId}/watch`, on ? 'DELETE' : 'POST'))) {
      setList(on ? list.filter((u) => u !== user.id) : [...list, user.id]);
      toast(on ? 'You stopped watching this project' : 'Watching: it stays on My projects and its updates come to you');
    }
    setBusy(false);
  };
  return (
    <button className={`btn ${on ? 'on' : ''}`} aria-pressed={on} disabled={busy} onClick={toggle}
      title={list.length ? `Watching: ${names}` : 'Keep this project on My projects and get its updates, without owning it'}>
      <Icon name="eye" />{on ? 'Watching' : 'Watch'}{list.length ? ` / ${list.length}` : ''}
    </button>
  );
}
