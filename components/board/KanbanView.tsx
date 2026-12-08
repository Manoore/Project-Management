'use client';
import { useState } from 'react';
import type { Column, Item } from '@/lib/types';
import { Icon } from '../Icon';
import { AvatarStack, LabelPill } from '../cells';
import { labelOf, onColor, shortDate, todayStr } from '../util';
import type { ViewProps } from './BoardView';

export function KanbanView({ b, items, openItem }: ViewProps) {
  const data = b.data!;
  const laneCols = data.board.columns.filter((c) => c.type === 'status' || c.type === 'priority');
  const [colId, setColId] = useState(laneCols[0]?.id ?? '');
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const col = laneCols.find((c) => c.id === colId) ?? laneCols[0];
  if (!col) return <div className="empty-view"><p>Add a Status or Priority column to use the Kanban view.</p></div>;

  const lanes = [...(col.labels ?? []), { id: '__empty', label: 'No ' + col.title.toLowerCase(), color: '#aab3bf' }];
  const groupOrder = new Map(data.groups.map((g, i) => [g.id, i]));
  const laneOf = (i: Item) => (labelOf(col, i.values[col.id]) ? String(i.values[col.id]) : '__empty');

  const drop = (laneId: string) => {
    if (drag === null) return;
    const item = data.items.find((i) => i.id === drag);
    setDrag(null); setOver(null);
    if (item && laneOf(item) !== laneId) b.updateItem(drag, { values: { [col.id]: laneId === '__empty' ? null : laneId } });
  };
  const add = async (laneId: string) => {
    const g = data.groups[0];
    if (!g) return;
    const item = await b.addItem(g.id, 'New item', laneId === '__empty' ? undefined : { [col.id]: laneId });
    if (item) openItem(item.id);
  };

  return (
    <div className="kanban-wrap">
      {laneCols.length > 1 && (
        <div className="view-opts"><label>Lanes by <select value={col.id} onChange={(e) => setColId(e.target.value)}>{laneCols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label></div>
      )}
      <div className="kanban">
        {lanes.map((l) => {
          const cards = items.filter((i) => laneOf(i) === l.id)
            .sort((a, z) => (groupOrder.get(a.group_id)! - groupOrder.get(z.group_id)!) || a.position - z.position);
          return (
            <section key={l.id} className={`lane ${over === l.id ? 'over' : ''}`}
              onDragOver={(e) => { if (drag !== null) { e.preventDefault(); setOver(l.id); } }}
              onDragLeave={() => setOver((o) => (o === l.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); drop(l.id); }} aria-label={l.label}>
              <header style={{ background: l.color, color: onColor(l.color) }}><span>{l.label}</span><span className="lane-count">{cards.length}</span></header>
              <div className="lane-body">
                {cards.map((i) => <Card key={i.id} item={i} cols={data.board.columns} laneCol={col} group={data.groups.find((g) => g.id === i.group_id)}
                  onOpen={() => openItem(i.id)} onDragStart={() => setDrag(i.id)} onDragEnd={() => { setDrag(null); setOver(null); }} dragging={drag === i.id} />)}
                <button className="lane-add" onClick={() => add(l.id)}><Icon name="plus" size={14} />Add item</button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Card({ item, cols, laneCol, group, onOpen, onDragStart, onDragEnd, dragging }: {
  item: Item; cols: Column[]; laneCol: Column; group?: { title: string; color: string };
  onOpen: () => void; onDragStart: () => void; onDragEnd: () => void; dragging: boolean;
}) {
  const people = [...new Set(cols.filter((c) => c.type === 'person').flatMap((c) => (item.values[c.id] as number[] | null) ?? []))];
  const dateCol = cols.find((c) => c.type === 'date' && item.values[c.id]);
  const due = dateCol ? (item.values[dateCol.id] as string) : null;
  const pills = cols.filter((c) => (c.type === 'status' || c.type === 'priority') && c.id !== laneCol.id && labelOf(c, item.values[c.id]));
  return (
    <article className={`card ${dragging ? 'dragging' : ''}`} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart(); }} onDragEnd={onDragEnd}
      onClick={onOpen} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}>
      {group && <span className="card-group" style={{ color: group.color }}>{group.title}</span>}
      <h4>{item.name}</h4>
      {pills.length > 0 && <div className="card-pills">{pills.map((c) => <LabelPill key={c.id} label={labelOf(c, item.values[c.id])} className="tiny" />)}</div>}
      <footer>
        <AvatarStack ids={people} size={22} />
        <span className="row gap-s">
          {item.update_count ? <span className="muted small"><Icon name="chat" size={13} /> {item.update_count}</span> : null}
          {due && <span className={`small ${due < todayStr() ? 'overdue' : 'muted'}`}>{shortDate(due)}</span>}
        </span>
      </footer>
    </article>
  );
}
