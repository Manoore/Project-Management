'use client';
import { useState } from 'react';
import type { Item, Timeline } from '@/lib/types';
import { Icon } from '../Icon';
import { addDays, diffDays, fmtDate, labelOf, MONTH_NAMES, todayStr } from '../util';
import type { ViewProps } from './BoardView';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function CalendarView({ b, items, openItem }: ViewProps) {
  const data = b.data!;
  const dateCols = data.board.columns.filter((c) => c.type === 'date' || c.type === 'timeline');
  const [colId, setColId] = useState(dateCols[0]?.id ?? '');
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [drag, setDrag] = useState<number | null>(null);
  const col = dateCols.find((c) => c.id === colId) ?? dateCols[0];
  if (!col) return <div className="empty-view"><p>Add a Date or Timeline column to use the Calendar view.</p></div>;

  const statusCol = data.board.columns.find((c) => c.type === 'status');
  const first = new Date(Date.UTC(ym.y, ym.m, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const start = addDays(fmtDate(first), -offset);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const today = todayStr();

  const onDay = (d: string) => items.filter((i) => {
    const v = i.values[col.id];
    if (!v) return false;
    if (col.type === 'date') return v === d;
    const t = v as Timeline;
    return t.start <= d && d <= t.end;
  });
  const undated = items.filter((i) => !i.values[col.id]);

  const dropOn = (d: string) => {
    if (drag === null) return;
    const item = data.items.find((i) => i.id === drag);
    setDrag(null);
    if (!item) return;
    if (col.type === 'date') b.updateItem(item.id, { values: { [col.id]: d } });
    else {
      const t = item.values[col.id] as Timeline | null;
      const len = t ? diffDays(t.start, t.end) : 0;
      b.updateItem(item.id, { values: { [col.id]: { start: d, end: addDays(d, len) } } });
    }
  };
  const addOn = async (d: string) => {
    const g = data.groups[0];
    if (!g) return;
    const item = await b.addItem(g.id, 'New item', { [col.id]: col.type === 'date' ? d : { start: d, end: d } });
    if (item) openItem(item.id);
  };
  const shift = (n: number) => setYm(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });

  const chip = (i: Item) => {
    const l = statusCol ? labelOf(statusCol, i.values[statusCol.id]) : undefined;
    return (
      <button key={i.id} className="cal-chip" draggable onDragStart={() => setDrag(i.id)} onDragEnd={() => setDrag(null)}
        onClick={(e) => { e.stopPropagation(); openItem(i.id); }} style={{ borderLeftColor: l?.color ?? data.groups.find((g) => g.id === i.group_id)?.color }}>
        {i.name}
      </button>
    );
  };

  return (
    <div className="calendar-wrap">
      <div className="view-opts">
        <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><Icon name="chevron" className="flip" /></button>
        <strong className="cal-title">{MONTH_NAMES[ym.m]} {ym.y}</strong>
        <button className="icon-btn" onClick={() => shift(1)} aria-label="Next month"><Icon name="chevron" /></button>
        <button className="btn ghost" onClick={() => setYm({ y: now.getFullYear(), m: now.getMonth() })}>Today</button>
        {dateCols.length > 1 && <label className="push">Dates from <select value={col.id} onChange={(e) => setColId(e.target.value)}>{dateCols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
      </div>
      <div className="calendar">
        {WEEKDAYS.map((w) => <div key={w} className="cal-wd">{w}</div>)}
        {days.map((d) => {
          const list = onDay(d);
          const inMonth = Number(d.slice(5, 7)) - 1 === ym.m;
          return (
            <div key={d} className={`cal-day ${inMonth ? '' : 'out'} ${d === today ? 'today' : ''}`}
              onDragOver={(e) => { if (drag !== null) e.preventDefault(); }} onDrop={() => dropOn(d)} onDoubleClick={() => addOn(d)}>
              <div className="cal-num"><span>{Number(d.slice(8))}</span><button className="icon-btn cal-add" onClick={() => addOn(d)} aria-label={`Add item on ${d}`}><Icon name="plus" size={13} /></button></div>
              {list.slice(0, 4).map(chip)}
              {list.length > 4 && <span className="muted small">+{list.length - 4} more</span>}
            </div>
          );
        })}
      </div>
      {undated.length > 0 && (
        <details className="undated"><summary>{undated.length} items without a {col.title.toLowerCase()}</summary><div className="undated-list">{undated.map(chip)}</div></details>
      )}
    </div>
  );
}
