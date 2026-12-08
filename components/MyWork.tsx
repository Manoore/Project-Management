'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Column, Item } from '@/lib/types';
import { api } from './api';
import { LabelPill } from './cells';
import { useApp } from './Shell';
import { addDays, isDone, itemDue, labelOf, shortDate, todayStr } from './util';
import { Icon } from './Icon';

type Row = Item & { board_name: string; group_title: string; group_color: string; columns: Column[] };

export function MyWork() {
  const { user, workspaces } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [showDone, setShowDone] = useState(false);
  useEffect(() => { api<Row[]>('/my-work').then(setRows).catch(() => setRows([])); }, []);

  const today = todayStr(), week = addDays(today, 7);
  const buckets: { title: string; test: (d: string | null) => boolean }[] = [
    { title: 'Overdue', test: (d) => !!d && d < today },
    { title: 'Today', test: (d) => d === today },
    { title: 'Next 7 days', test: (d) => !!d && d > today && d <= week },
    { title: 'Later', test: (d) => !!d && d > week },
    { title: 'No date', test: (d) => !d },
  ];
  const visible = (rows ?? []).filter((r) => showDone || !isDone(r, r.columns.find((c) => c.type === 'status')));
  const boards = workspaces.flatMap((w) => w.boards);
  const hour = new Date().getHours();

  return (
    <div className="page-pad my-work">
      <h1>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, {user.name.split(' ')[0]}</h1>
      <p className="muted">Everything assigned to you across {boards.length} {boards.length === 1 ? 'board' : 'boards'}.</p>
      <div className="row gap toolbar">
        <label className="row gap-s"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show done items</label>
      </div>
      {!rows ? <div className="spinner" /> : !visible.length ? (
        <div className="empty-view">
          <Icon name="check" size={32} />
          <p>Nothing assigned to you{showDone ? '' : ' right now'}. Assign yourself in a Person column and it shows up here.</p>
          {boards[0] && <Link className="btn primary" href={`/boards/${boards[0].id}`}>Open {boards[0].name}</Link>}
        </div>
      ) : buckets.map((bk) => {
        const list = visible.filter((r) => bk.test(itemDue(r, r.columns)));
        if (!list.length) return null;
        return (
          <section key={bk.title} className="mw-section">
            <h2>{bk.title} <span className="muted small">{list.length}</span></h2>
            <ul>
              {list.map((r) => {
                const st = r.columns.find((c) => c.type === 'status');
                const due = itemDue(r, r.columns);
                return (
                  <li key={r.id}>
                    <span className="gbar" style={{ background: r.group_color }} />
                    <Link href={`/boards/${r.board_id}?item=${r.id}`} className="mw-name">{r.name}</Link>
                    <span className="muted small">{r.board_name} · {r.group_title}</span>
                    {st && <LabelPill label={labelOf(st, r.values[st.id])} className="tiny" />}
                    <span className={`small mw-date ${due && due < today ? 'overdue' : 'muted'}`}>{due ? shortDate(due) : ''}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
