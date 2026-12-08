'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Column, Item } from '@/lib/types';
import { hoursColumns, isBlockedLabel } from '@/lib/health';
import { HoursPrompt } from './HoursPrompt';
import { api, attempt, toast } from './api';
import { LabelPill } from './cells';
import { Modal } from './Popover';
import { useApp } from './Shell';
import { addDays, isDone, itemDue, labelOf, parseDate, shortDate, todayStr } from './util';
import { Icon } from './Icon';

type Row = Item & { board_name: string; group_title: string; group_color: string; columns: Column[] };

/** The person's week: what is late, what is due today, and what is left before the weekend. */
export function MyWork() {
  const { user, workspaces } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [stuck, setStuck] = useState<Row | null>(null);
  const [askHours, setAskHours] = useState<Row | null>(null);
  useEffect(() => { api<Row[]>('/my-work').then(setRows).catch(() => setRows([])); }, []);

  const today = todayStr();
  const dow = parseDate(today).getUTCDay(); // 0 = Sunday
  const weekEnd = addDays(today, dow === 0 ? 0 : 7 - dow);
  const buckets: { title: string; hint?: string; test: (d: string | null) => boolean }[] = [
    { title: 'Overdue', test: (d) => !!d && d < today },
    { title: 'Today', test: (d) => d === today },
    { title: 'Rest of this week', test: (d) => !!d && d > today && d <= weekEnd },
    { title: 'Later', test: (d) => !!d && d > weekEnd },
    { title: 'No date', hint: 'Give these a due date so they land in a week', test: (d) => !d },
  ];
  const statusOf = (r: Row) => r.columns.find((c) => c.type === 'status');
  const visible = (rows ?? []).filter((r) => showDone || !isDone(r, statusOf(r)));
  const boards = workspaces.flatMap((w) => w.boards);
  const hour = new Date().getHours();
  const open = (rows ?? []).filter((r) => !isDone(r, statusOf(r)));
  const overdue = open.filter((r) => { const d = itemDue(r, r.columns); return d && d < today; }).length;
  const dueWeek = open.filter((r) => { const d = itemDue(r, r.columns); return d && d >= today && d <= weekEnd; }).length;

  const setStatus = async (r: Row, pick: 'done' | 'stuck') => {
    const st = statusOf(r);
    const label = st?.labels?.find((l) => (pick === 'done' ? l.done : isBlockedLabel(l)));
    if (!st || !label) { toast(`This board has no ${pick === 'done' ? 'done' : 'stuck'} status`); return false; }
    const item = await attempt(api<Item>(`/items/${r.id}`, 'PATCH', { values: { [st.id]: label.id } }));
    if (item) setRows((rs) => rs?.map((x) => (x.id === r.id ? { ...x, values: item.values } : x)) ?? null);
    const actual = hoursColumns(r.columns).actual;
    if (item && pick === 'done' && actual && item.values[actual.id] == null) setAskHours({ ...r, values: item.values });
    return !!item;
  };

  return (
    <div className="page-pad my-work">
      <h1>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, {user.name.split(' ')[0]}</h1>
      <p className="muted">
        Your week across {boards.length} {boards.length === 1 ? 'board' : 'boards'}
        {rows && <>: <strong className={overdue ? 'overdue' : ''}>{overdue} overdue</strong>, {dueWeek} due by {shortDate(weekEnd)}.</>}
      </p>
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
            <h2>{bk.title} <span className="muted small">{list.length}</span>{bk.hint && <span className="muted small"> · {bk.hint}</span>}</h2>
            <ul>
              {list.map((r) => {
                const st = statusOf(r);
                const due = itemDue(r, r.columns);
                const done = isDone(r, st);
                return (
                  <li key={r.id} className="mw-row">
                    <span className="gbar" style={{ background: r.group_color }} />
                    <Link href={`/boards/${r.board_id}?item=${r.id}`} className="mw-name">{r.name}</Link>
                    <span className="muted small mw-where">{r.board_name} · {r.group_title}</span>
                    {st && <LabelPill label={labelOf(st, r.values[st.id])} className="tiny" />}
                    <span className={`small mw-date ${due && due < today && !done ? 'overdue' : 'muted'}`}>{due ? shortDate(due) : ''}</span>
                    <span className="mw-actions">
                      {!done && <button className="btn ghost" onClick={() => setStuck(r)} aria-label={`I'm stuck on ${r.name}`}>I&apos;m stuck</button>}
                      {!done && <button className="btn" onClick={() => setStatus(r, 'done')} aria-label={`Mark ${r.name} done`}><Icon name="check" size={14} />Done</button>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {askHours && (() => {
        const h = hoursColumns(askHours.columns);
        return <HoursPrompt name={askHours.name} planned={h.estimate ? askHours.values[h.estimate.id] : null} onClose={() => setAskHours(null)}
          onSave={(n) => attempt(api(`/items/${askHours.id}`, 'PATCH', { values: { [h.actual!.id]: n } }))} />;
      })()}
      {stuck && <StuckDialog row={stuck} onClose={() => setStuck(null)} markStuck={() => setStatus(stuck, 'stuck')} />}
    </div>
  );
}

function StuckDialog({ row, onClose, markStuck }: { row: Row; onClose: () => void; markStuck: () => Promise<boolean> }) {
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="What's in the way?" onClose={onClose}>
      <form className="form-stack" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        if (await markStuck()) {
          if (why.trim()) await attempt(api(`/items/${row.id}/updates`, 'POST', { body: `Stuck: ${why.trim()}` }));
          toast('Marked as stuck');
          onClose();
        }
        setBusy(false);
      }}>
        <p className="muted">“{row.name}” will show as stuck, and your note is added to the task so its owner can see it.</p>
        <label className="pw-label">What do you need?<textarea autoFocus rows={3} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. Waiting on sign-off from Finance" /></label>
        <div className="row gap"><span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>Mark stuck</button></div>
      </form>
    </Modal>
  );
}
