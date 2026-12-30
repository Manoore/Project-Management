'use client';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Item, Timeline } from '@/lib/types';
import { addDays, diffDays, labelOf, MONTH_NAMES, parseDate, todayStr } from '../util';
import type { ViewProps } from './BoardView';
import { ColumnResizer, useSavedWidth } from './ColumnResizer';

type DragState = { id: number; mode: 'move' | 'end' | 'start'; x: number; orig: Timeline; delta: number };

export function TimelineView({ b, items, openItem }: ViewProps) {
  const data = b.data!;
  const cols = [...data.board.columns.filter((c) => c.type === 'timeline'), ...data.board.columns.filter((c) => c.type === 'date')];
  const [colId, setColId] = useState(cols[0]?.id ?? '');
  const [zoom, setZoom] = useState<'week' | 'month'>('week');
  const [colorBy, setColorBy] = useState<'group' | 'status'>('group');
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [namesWidth, setNamesWidth] = useSavedWidth('planascend.timelineNamesWidth');
  const ganttRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const col = cols.find((c) => c.id === colId) ?? cols[0];
  const dayW = zoom === 'week' ? 34 : 12;
  const statusCol = data.board.columns.find((c) => c.type === 'status');

  const span = (i: Item): Timeline | null => {
    if (!col) return null;
    const v = i.values[col.id];
    if (!v) return null;
    if (col.type === 'date') return { start: v as string, end: v as string };
    return v as Timeline;
  };

  const { start, days } = useMemo(() => {
    const today = todayStr();
    let lo = addDays(today, -14), hi = addDays(today, 45);
    for (const i of items) { const s = span(i); if (s) { if (s.start < lo) lo = s.start; if (s.end > hi) hi = s.end; } }
    lo = addDays(lo, -3); hi = addDays(hi, 7);
    const wd = (parseDate(lo).getUTCDay() + 6) % 7;
    lo = addDays(lo, -wd);
    return { start: lo, days: diffDays(lo, hi) + 1 };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, col?.id]);

  // Bring today into view whenever the scale changes.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = Math.max(0, diffDays(start, todayStr()) * dayW - el.clientWidth / 4);
  }, [start, dayW, col?.id]);

  if (!col) return <div className="empty-view"><p>Add a Timeline or Date column to use the Timeline view.</p></div>;

  const today = todayStr();
  const x = (d: string) => diffDays(start, d) * dayW;
  const dayList = Array.from({ length: days }, (_, i) => addDays(start, i));
  const months: { label: string; left: number; width: number }[] = [];
  for (const d of dayList) {
    const label = `${MONTH_NAMES[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
    const last = months.at(-1);
    if (last?.label === label) last.width += dayW; else months.push({ label, left: x(d), width: dayW });
  }

  const begin = (e: React.PointerEvent, i: Item, mode: DragState['mode']) => {
    const s = span(i);
    if (!s) return;
    e.preventDefault(); e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const st = { id: i.id, mode, x: e.clientX, orig: s, delta: 0 };
    dragRef.current = st; setDrag(st);
  };
  const moveDrag = (e: React.PointerEvent) => {
    const st = dragRef.current;
    if (!st) return;
    const delta = Math.round((e.clientX - st.x) / dayW);
    if (delta !== st.delta) { dragRef.current = { ...st, delta }; setDrag(dragRef.current); }
  };
  const endDrag = () => {
    const st = dragRef.current;
    dragRef.current = null; setDrag(null);
    if (!st) return;
    if (st.delta === 0) { if (st.mode === 'move') openItem(st.id); return; }
    const next = shifted(st);
    b.updateItem(st.id, { values: { [col.id]: col.type === 'date' ? next.start : next } });
  };
  const shifted = (st: DragState): Timeline => {
    if (st.mode === 'move') return { start: addDays(st.orig.start, st.delta), end: addDays(st.orig.end, st.delta) };
    if (st.mode === 'end') { const end = addDays(st.orig.end, st.delta); return { start: st.orig.start, end: end < st.orig.start ? st.orig.start : end }; }
    const s = addDays(st.orig.start, st.delta); return { start: s > st.orig.end ? st.orig.end : s, end: st.orig.end };
  };

  return (
    <div className="timeline-wrap">
      <div className="view-opts">
        <div className="seg">
          <button className={zoom === 'week' ? 'on' : ''} onClick={() => setZoom('week')}>Days</button>
          <button className={zoom === 'month' ? 'on' : ''} onClick={() => setZoom('month')}>Months</button>
        </div>
        {statusCol && <label>Color by <select value={colorBy} onChange={(e) => setColorBy(e.target.value as 'group' | 'status')}><option value="group">Group</option><option value="status">{statusCol.title}</option></select></label>}
        {cols.length > 1 && <label>Dates from <select value={col.id} onChange={(e) => setColId(e.target.value)}>{cols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
        <span className="muted small push">Drag bars to reschedule{col.type === 'timeline' ? ', drag the ends to resize' : ''}.</span>
      </div>
      <div className="gantt" ref={ganttRef} style={{ '--names-w': namesWidth ? `${namesWidth}px` : undefined } as CSSProperties} onPointerMove={moveDrag} onPointerUp={endDrag}>
        <div className="gantt-names">
          <div className="gantt-corner"><ColumnResizer label="task names" name="--names-w" box={ganttRef} texts=".gantt-name" pad={30} min={120} width={namesWidth} save={setNamesWidth} /></div>
          {data.groups.map((g) => {
            const rows = items.filter((i) => i.group_id === g.id).sort((a, z) => a.position - z.position);
            if (!rows.length) return null;
            return (
              <div key={g.id}>
                <div className="gantt-group" style={{ color: g.color }}>{g.title}</div>
                {rows.map((i) => <button key={i.id} className="gantt-name" title={i.name} onClick={() => openItem(i.id)}>{i.name}</button>)}
              </div>
            );
          })}
        </div>
        <div className="gantt-scroll" ref={scrollRef}>
          <div className="gantt-inner" style={{ width: days * dayW }}>
            <div className="gantt-scale">
              <div className="gantt-months">{months.map((m) => <span key={m.label} style={{ left: m.left, width: m.width }}>{m.width > 60 ? m.label : ''}</span>)}</div>
              <div className="gantt-days">
                {dayList.map((d) => {
                  const wd = (parseDate(d).getUTCDay() + 6) % 7;
                  return <span key={d} className={`${wd >= 5 ? 'wkend' : ''} ${d === today ? 'today' : ''}`} style={{ width: dayW }}>{zoom === 'week' ? Number(d.slice(8)) : wd === 0 ? Number(d.slice(8)) : ''}</span>;
                })}
              </div>
            </div>
            <div className="gantt-today" style={{ left: x(today) + dayW / 2 }} />
            {data.groups.map((g) => {
              const rows = items.filter((i) => i.group_id === g.id).sort((a, z) => a.position - z.position);
              if (!rows.length) return null;
              return (
                <div key={g.id}>
                  <div className="gantt-row group-gap" />
                  {rows.map((i) => {
                    let s = span(i);
                    if (s && drag?.id === i.id) s = shifted(drag);
                    const l = statusCol ? labelOf(statusCol, i.values[statusCol.id]) : undefined;
                    const color = colorBy === 'status' ? (l?.color ?? '#aab3bf') : g.color;
                    return (
                      <div key={i.id} className="gantt-row">
                        {s ? (
                          <div className={`gantt-bar ${drag?.id === i.id ? 'dragging' : ''}`} style={{ left: x(s.start), width: (diffDays(s.start, s.end) + 1) * dayW, background: color }}
                            onPointerDown={(e) => begin(e, i, 'move')} title={`${i.name}: ${s.start} to ${s.end}`}>
                            {col.type === 'timeline' && <span className="gb-handle l" onPointerDown={(e) => begin(e, i, 'start')} />}
                            <span className={`gb-label ${(diffDays(s.start, s.end) + 1) * dayW < 90 ? 'outside' : ''}`}>{i.name}</span>
                            {col.type === 'timeline' && <span className="gb-handle r" onPointerDown={(e) => begin(e, i, 'end')} />}
                          </div>
                        ) : (
                          <button className="gantt-set" style={{ left: x(today) }} onClick={() => b.updateItem(i.id, { values: { [col.id]: col.type === 'date' ? today : { start: today, end: addDays(today, 4) } } })}>Set dates</button>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
