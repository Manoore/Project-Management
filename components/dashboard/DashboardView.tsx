'use client';
import { askConfirm, askText } from '../dialogs';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Board, Column, ColumnType, Dashboard, Group, Item, Widget, WidgetType } from '@/lib/types';
import { api, attempt } from '../api';
import { Icon } from '../Icon';
import { Modal, Popover } from '../Popover';
import { Avatar, InlineText, LabelPill } from '../cells';
import { useApp } from '../Shell';
import { addDays, fmtNumber, isDone, itemDue, labelOf, onColor, shortDate, todayStr } from '../util';

type Data = { dashboard: Dashboard; boards: Board[]; groups: Group[]; items: Item[] };

const WIDGETS: { type: WidgetType; name: string; hint: string; needs?: ColumnType[] }[] = [
  { type: 'numbers', name: 'Numbers', hint: 'Count items or total a number column', needs: ['numbers'] },
  { type: 'chart', name: 'Chart', hint: 'Bar or pie chart of a status, priority or person column', needs: ['status', 'priority', 'person'] },
  { type: 'battery', name: 'Progress battery', hint: 'Share of items that are done', needs: ['status'] },
  { type: 'workload', name: 'Workload', hint: 'Open and done items per person', needs: ['person'] },
  { type: 'list', name: 'Item list', hint: 'Overdue or upcoming items' },
];

const colKey = (c: Column) => `${c.title}|${c.type}`;

export function DashboardView({ id, embedded = false, onChanged }: { id: number; embedded?: boolean; onChanged?: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [addEl, setAddEl] = useState<HTMLElement | null>(null);
  const [boardsEl, setBoardsEl] = useState<HTMLElement | null>(null);
  const [drill, setDrill] = useState<{ title: string; items: Item[] } | null>(null);
  const { workspaces, reload } = useApp();
  const router = useRouter();

  const load = useCallback(async () => {
    try { setData(await api<Data>(`/dashboards/${id}`)); setError(''); } catch (e) { setError((e as Error).message); }
  }, [id]);
  useEffect(() => { setData(null); load(); }, [load]);

  if (error) return <div className="page-pad"><h2>Dashboard unavailable</h2><p className="muted">{error}</p></div>;
  if (!data) return <div className="center-screen"><div className="spinner" /></div>;
  const d = data.dashboard;

  const save = async (patch: Partial<Dashboard>, refetch = false) => {
    setData({ ...data, dashboard: { ...d, ...patch } });
    await attempt(api(`/dashboards/${id}`, 'PATCH', patch));
    if (refetch) load();
    onChanged?.();
  };
  const allBoards = workspaces.flatMap((w) => w.boards.map((b) => ({ ...b, ws: w.name })));
  const columns = new Map<string, Column>();
  for (const b of data.boards) for (const c of b.columns) if (!columns.has(colKey(c))) columns.set(colKey(c), c);

  const addWidget = (type: WidgetType) => {
    const spec = WIDGETS.find((w) => w.type === type)!;
    const col = spec.needs ? [...columns.values()].find((c) => spec.needs!.includes(c.type)) : undefined;
    const w: Widget = { id: `w_${Math.random().toString(36).slice(2, 9)}`, type, title: spec.name, ...(col ? { columnId: colKey(col) } : {}),
      ...(type === 'chart' ? { chart: 'bar' } : {}), ...(type === 'numbers' ? { aggregate: col ? 'sum' : 'count' } : {}), ...(type === 'list' ? { filter: 'overdue' } : {}) };
    save({ widgets: [...d.widgets, w] });
    setAddEl(null);
  };

  return (
    <div className={`dashboard ${embedded ? 'embedded' : ''}`}>
      <header className="board-head">
        <div className="board-title-row">
          <h1><InlineText value={d.name} onSave={async (name) => { await save({ name }); reload(); }} /></h1>
          <div className="row gap">
            <button className="btn" onClick={(e) => setBoardsEl(e.currentTarget)}><Icon name="board" />{d.board_ids.length} {d.board_ids.length === 1 ? 'board' : 'boards'}</button>
            <button className="btn primary" onClick={(e) => setAddEl(e.currentTarget)}><Icon name="plus" />Add widget</button>
            <button className="icon-btn" aria-label="Delete dashboard" title="Delete dashboard" onClick={async () => {
              if (!await askConfirm({ title: 'Delete dashboard', message: `Delete dashboard "${d.name}"?` })) return;
              if (await attempt(api(`/dashboards/${id}`, 'DELETE'))) { await reload(); onChanged?.(); router.push('/dashboards'); }
            }}><Icon name="trash" /></button>
          </div>
        </div>
        <p className="muted">Live summary of {data.items.length} items across {data.boards.map((b) => b.name).join(', ') || 'no boards yet'}.</p>
      </header>
      {boardsEl && (
        <Popover anchor={boardsEl} onClose={() => setBoardsEl(null)} width={280} align="end">
          <div className="filter-list">
            <p className="muted small">Boards shown on this dashboard</p>
            {allBoards.map((b) => (
              <label key={b.id}>
                <input type="checkbox" checked={d.board_ids.includes(b.id)} onChange={() => save({ board_ids: d.board_ids.includes(b.id) ? d.board_ids.filter((x) => x !== b.id) : [...d.board_ids, b.id] }, true)} />
                <span>{b.name} <span className="muted small">· {b.ws}</span></span>
              </label>
            ))}
          </div>
        </Popover>
      )}
      {addEl && (
        <Popover anchor={addEl} onClose={() => setAddEl(null)} width={280} align="end">
          <div className="menu type-menu">
            {WIDGETS.map((w) => <button key={w.type} onClick={() => addWidget(w.type)}><span><strong>{w.name}</strong><span className="muted small block">{w.hint}</span></span></button>)}
          </div>
        </Popover>
      )}
      {drill && <DrillDown title={drill.title} items={drill.items} data={data} onClose={() => setDrill(null)} />}
      <div className="widgets">
        {d.widgets.map((w) => (
          <WidgetCard key={w.id} w={w} data={data} columns={columns}
            onChange={(nw) => save({ widgets: d.widgets.map((x) => (x.id === w.id ? nw : x)) })}
            onRemove={() => save({ widgets: d.widgets.filter((x) => x.id !== w.id) })}
            drill={(title, items) => setDrill({ title, items })} />
        ))}
        {!d.widgets.length && <div className="empty-view"><p>Add a widget to start summarizing your boards.</p></div>}
      </div>
    </div>
  );
}

/**
 * Finds the matching column on a board: by id, then by title and type. A key may be a
 * column id from another board (seeded widgets store ids), so that column's title and type are used.
 */
function resolve(board: Board, key: string | undefined, all: Board[]): Column | undefined {
  if (!key) return undefined;
  const own = board.columns.find((c) => c.id === key);
  if (own) return own;
  const source = all.flatMap((b) => b.columns).find((c) => c.id === key);
  const wanted = source ? colKey(source) : key;
  return board.columns.find((c) => colKey(c) === wanted);
}

function WidgetCard({ w, data, columns, onChange, onRemove, drill }: { w: Widget; data: Data; columns: Map<string, Column>; onChange: (w: Widget) => void; onRemove: () => void; drill: Drill }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const spec = WIDGETS.find((x) => x.type === w.type)!;
  const options = [...columns.values()].filter((c) => spec.needs?.includes(c.type));
  const ref = (() => { for (const b of data.boards) { const c = resolve(b, w.columnId, data.boards); if (c) return c; } return undefined; })();
  return (
    <section className={`widget w-${w.type}`}>
      <header>
        <h3>{w.title}</h3>
        <button className="icon-btn" onClick={(e) => setEl(e.currentTarget)} aria-label="Widget settings"><Icon name="dots" /></button>
      </header>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={260} align="end">
          <div className="form-stack">
            <label>Title<input value={w.title} onChange={(e) => onChange({ ...w, title: e.target.value })} /></label>
            {spec.needs && (
              <label>Column<select value={ref ? colKey(ref) : ''} onChange={(e) => onChange({ ...w, columnId: e.target.value || undefined })}>
                {w.type === 'numbers' && <option value="">None (count items)</option>}
                {options.map((c) => <option key={colKey(c)} value={colKey(c)}>{c.title}</option>)}
              </select></label>
            )}
            {w.type === 'numbers' && ref && (
              <label>Show<select value={w.aggregate ?? 'sum'} onChange={(e) => onChange({ ...w, aggregate: e.target.value as Widget['aggregate'] })}>
                <option value="sum">Sum</option><option value="avg">Average</option><option value="count">Count of items</option>
              </select></label>
            )}
            {w.type === 'chart' && (
              <label>Chart<select value={w.chart ?? 'bar'} onChange={(e) => onChange({ ...w, chart: e.target.value as 'bar' | 'pie' })}><option value="bar">Bar</option><option value="pie">Pie</option></select></label>
            )}
            {w.type === 'list' && (
              <label>Items<select value={w.filter ?? 'overdue'} onChange={(e) => onChange({ ...w, filter: e.target.value as Widget['filter'] })}>
                <option value="overdue">Overdue</option><option value="due_week">Due in the next 7 days</option><option value="all">All open items</option>
              </select></label>
            )}
            <button className="btn danger" onClick={() => { setEl(null); onRemove(); }}><Icon name="trash" />Remove widget</button>
          </div>
        </Popover>
      )}
      <div className="widget-body"><WidgetBody w={w} data={data} refCol={ref} drill={drill} /></div>
    </section>
  );
}

type Bucket = { key: string; label: string; color: string; n: number; items: Item[] };
type Drill = (title: string, items: Item[]) => void;

function WidgetBody({ w, data, refCol, drill }: { w: Widget; data: Data; refCol?: Column; drill: Drill }) {
  const { userById } = useApp();
  const boardOf = useMemo(() => new Map(data.boards.map((b) => [b.id, b])), [data.boards]);

  if (w.type === 'numbers') {
    const agg = refCol ? w.aggregate ?? 'sum' : 'count';
    let n = 0;
    if (agg === 'count') n = data.items.length;
    else {
      const nums = data.items.map((i) => { const c = resolve(boardOf.get(i.board_id)!, w.columnId, data.boards); return c ? i.values[c.id] : null; }).filter((v): v is number => typeof v === 'number');
      n = nums.reduce((a, x) => a + x, 0);
      if (agg === 'avg') n = nums.length ? n / nums.length : 0;
    }
    return <div className="big-number clickable" role="button" tabIndex={0} onClick={() => drill(w.title, data.items)}>{fmtNumber(Math.round(n * 100) / 100, agg === 'count' ? undefined : refCol?.unit)}<span className="muted small">{agg === 'count' ? 'items' : `${agg === 'avg' ? 'average' : 'total'} ${refCol?.title.toLowerCase()}`}</span></div>;
  }

  if (w.type === 'chart' || w.type === 'battery') {
    if (!refCol) return <p className="muted">Pick a column in the widget settings.</p>;
    const buckets = new Map<string, Bucket>();
    const bump = (key: string, label: string, color: string, item: Item) => { const x = buckets.get(key) ?? { key, label, color, n: 0, items: [] }; x.n++; x.items.push(item); buckets.set(key, x); };
    for (const i of data.items) {
      const c = resolve(boardOf.get(i.board_id)!, w.columnId, data.boards);
      const v = c ? i.values[c.id] : null;
      if (refCol.type === 'person') {
        const ids = (v as number[] | null) ?? [];
        if (!ids.length) bump('none', 'Unassigned', '#c3cad3', i);
        for (const u of ids) { const user = userById.get(u); bump(`u${u}`, user?.name ?? 'Unknown', user?.color ?? '#999', i); }
      } else {
        const l = c ? labelOf(c, v) : undefined;
        if (l) bump(l.label, l.label, l.color, i); else bump('__empty', 'Empty', '#c3cad3', i);
      }
    }
    const list = [...buckets.values()];
    const order = refCol.labels?.map((l) => l.label) ?? [];
    list.sort((a, b) => (order.indexOf(a.label) + 1 || 99) - (order.indexOf(b.label) + 1 || 99) || b.n - a.n);
    const total = list.reduce((a, b) => a + b.n, 0);
    if (w.type === 'battery') {
      const doneItems = data.items.filter((i) => isDone(i, resolve(boardOf.get(i.board_id)!, w.columnId, data.boards)));
      const done = doneItems.length;
      const pct = data.items.length ? Math.round((done / data.items.length) * 100) : 0;
      return (
        <div className="battery">
          <div className="big-number clickable" role="button" tabIndex={0} onClick={() => drill(`${w.title}: done`, doneItems)}>{pct}%<span className="muted small">done ({done} of {data.items.length})</span></div>
          <div className="battery-bar">{list.map((b) => <span key={b.key} className="clickable" onClick={() => drill(`${w.title}: ${b.label}`, b.items)} title={`${b.label}: ${b.n}`} style={{ width: `${(b.n / (total || 1)) * 100}%`, background: b.color }} />)}</div>
          <Legend list={list} onPick={(b) => drill(`${w.title}: ${b.label}`, b.items)} />
        </div>
      );
    }
    if (!total) return <p className="muted">No items yet.</p>;
    const pick = (b: Bucket) => drill(`${w.title}: ${b.label}`, b.items);
    return w.chart === 'pie' ? <Pie list={list} total={total} onPick={pick} /> : <Bars list={list} onPick={pick} />;
  }

  if (w.type === 'workload') {
    if (!refCol) return <p className="muted">Pick a person column in the widget settings.</p>;
    const per = new Map<number, { open: number; done: number; items: Item[] }>();
    for (const i of data.items) {
      const b = boardOf.get(i.board_id)!;
      const c = resolve(b, w.columnId, data.boards);
      const status = b.columns.find((x) => x.type === 'status');
      for (const u of ((c ? i.values[c.id] : null) as number[] | null) ?? []) {
        const x = per.get(u) ?? { open: 0, done: 0, items: [] };
        x.items.push(i);
        if (isDone(i, status)) x.done++; else x.open++;
        per.set(u, x);
      }
    }
    const rows = [...per.entries()].sort((a, b) => b[1].open - a[1].open);
    const max = Math.max(1, ...rows.map(([, x]) => x.open + x.done));
    if (!rows.length) return <p className="muted">Nobody is assigned yet.</p>;
    return (
      <div className="workload">
        {rows.map(([u, x]) => (
          <div key={u} className="wl-row clickable" role="button" tabIndex={0} onClick={() => drill(`${w.title}: ${userById.get(u)?.name ?? 'Unknown'}`, x.items)}>
            <Avatar user={userById.get(u)} size={26} /><span className="wl-name">{userById.get(u)?.name ?? 'Unknown'}</span>
            <span className="wl-bar"><span className="open" style={{ width: `${(x.open / max) * 100}%` }} /><span className="done" style={{ width: `${(x.done / max) * 100}%` }} /></span>
            <span className="small">{x.open} open · {x.done} done</span>
          </div>
        ))}
      </div>
    );
  }

  // list
  const today = todayStr(), week = addDays(today, 7);
  const rows = data.items.map((i) => {
    const b = boardOf.get(i.board_id)!;
    return { i, b, due: itemDue(i, b.columns), done: isDone(i, b.columns.find((c) => c.type === 'status')) };
  }).filter((r) => !r.done && (w.filter === 'all' || (r.due && (w.filter === 'overdue' ? r.due < today : r.due >= today && r.due <= week))))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));
  if (!rows.length) return <p className="muted">{w.filter === 'overdue' ? 'Nothing is overdue. Nice.' : 'No items.'}</p>;
  return (
    <ul className="wlist-items">
      {rows.slice(0, 50).map(({ i, b, due }) => {
        const st = b.columns.find((c) => c.type === 'status');
        return (
          <li key={i.id}>
            <span className="wlist-main">
              <Link href={`/boards/${b.id}?item=${i.id}`} title={i.name}>{i.name}</Link>
              <span className="muted small">{b.name}</span>
            </span>
            {st && <LabelPill label={labelOf(st, i.values[st.id])} className="tiny" />}
            {due && <span className={`small nowrap ${due < today ? 'overdue' : 'muted'}`}>{shortDate(due)}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function Legend({ list, onPick }: { list: Bucket[]; onPick: (b: Bucket) => void }) {
  return <ul className="legend">{list.map((b) => <li key={b.key} className="clickable" onClick={() => onPick(b)}><span className="dot" style={{ background: b.color }} />{b.label}<span className="muted">{b.n}</span></li>)}</ul>;
}

function Bars({ list, onPick }: { list: Bucket[]; onPick: (b: Bucket) => void }) {
  const max = Math.max(...list.map((b) => b.n));
  return (
    <div className="bars">
      {list.map((b) => (
        <button key={b.key} className="bar-col clickable" onClick={() => onPick(b)} aria-label={`${b.label}: ${b.n} items`}>
          <span className="bar-val">{b.n}</span>
          <span className="bar" style={{ height: `${(b.n / max) * 100}%`, background: b.color }} />
          <span className="bar-label" title={b.label}>{b.label}</span>
        </button>
      ))}
    </div>
  );
}

function Pie({ list, total, onPick }: { list: Bucket[]; total: number; onPick: (b: Bucket) => void }) {
  let acc = 0;
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className="pie-wrap">
      <svg viewBox="0 0 140 140" width="150" height="150" role="img" aria-label={list.map((b) => `${b.label} ${b.n}`).join(', ')}>
        {list.map((b) => {
          const len = (b.n / total) * c;
          const el = <circle key={b.key} className="clickable" onClick={() => onPick(b)} cx="70" cy="70" r={r} fill="none" stroke={b.color} strokeWidth="26" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)"><title>{`${b.label}: ${b.n}`}</title></circle>;
          acc += len;
          return el;
        })}
        <text x="70" y="76" textAnchor="middle" className="pie-total">{total}</text>
      </svg>
      <ul className="legend">{list.map((b) => <li key={b.key} className="clickable" onClick={() => onPick(b)}><span className="dot" style={{ background: b.color }} />{b.label}<span className="muted">{Math.round((b.n / total) * 100)}%</span></li>)}</ul>
    </div>
  );
}

function DrillDown({ title, items, data, onClose }: { title: string; items: Item[]; data: Data; onClose: () => void }) {
  const today = todayStr();
  return (
    <Modal title={title} onClose={onClose} wide>
      <p className="muted">{items.length} {items.length === 1 ? 'item' : 'items'}. Click one to open it on its board.</p>
      <ul className="drill-list">
        {items.map((i) => {
          const b = data.boards.find((x) => x.id === i.board_id)!;
          const st = b.columns.find((c) => c.type === 'status');
          const due = itemDue(i, b.columns);
          const g = data.groups.find((x) => x.id === i.group_id);
          return (
            <li key={i.id}>
              <Link href={`/boards/${b.id}?item=${i.id}`}>{i.name}</Link>
              <span className="muted small">{b.name}{g ? ` · ${g.title}` : ''}</span>
              {st ? <LabelPill label={labelOf(st, i.values[st.id])} className="tiny" /> : <span />}
              <span className={`small ${due && due < today ? 'overdue' : 'muted'}`}>{due ? shortDate(due) : ''}</span>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
