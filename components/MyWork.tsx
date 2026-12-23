'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Column, Handoff, Item } from '@/lib/types';
import type { ClinicProject } from '@/lib/clinic-week';
import { hoursColumns, isBlockedLabel } from '@/lib/health';
import { HoursPrompt } from './HoursPrompt';
import { api, attempt, stuckMessage, toast } from './api';
import { LabelPill } from './cells';
import { Modal } from './Popover';
import { useApp } from './Shell';
import { addDays, isDone, itemDue, labelOf, parseDate, shortDate, todayStr } from './util';
import { Icon } from './Icon';

type Row = Item & { board_name: string; group_title: string; group_color: string; columns: Column[] };

/** The person's week: what is late, what is due today, and what is left before the weekend. */
export function MyWork() {
  const { user, workspaces, userById } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [stuck, setStuck] = useState<Row | null>(null);
  const [askHours, setAskHours] = useState<Row | null>(null);
  const [confirm, setConfirm] = useState<Handoff[]>([]);
  const [answering, setAnswering] = useState<Handoff | null>(null);
  const [clinics, setClinics] = useState<ClinicProject[]>([]);
  const load = () => api<{ items: Row[]; confirm: Handoff[]; clinics?: ClinicProject[] }>('/my-work')
    .then((r) => { setRows(r.items); setConfirm(r.confirm); setClinics(r.clinics ?? []); }).catch(() => setRows([]));
  useEffect(() => { load(); }, []);
  const confirmIds = new Set(confirm.map((h) => h.confirm_item_id));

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
  const visible = (rows ?? []).filter((r) => !confirmIds.has(r.id) && (showDone || !isDone(r, statusOf(r))));
  const boards = workspaces.flatMap((w) => w.boards);
  const hour = new Date().getHours();
  const open = (rows ?? []).filter((r) => !isDone(r, statusOf(r)));
  const overdue = open.filter((r) => { const d = itemDue(r, r.columns); return d && d < today; }).length;
  const dueWeek = open.filter((r) => { const d = itemDue(r, r.columns); return d && d >= today && d <= weekEnd; }).length;

  const setStatus = async (r: Row, pick: 'done' | 'stuck', note?: string) => {
    const st = statusOf(r);
    const label = st?.labels?.find((l) => (pick === 'done' ? l.done : isBlockedLabel(l)));
    if (!st || !label) { toast(`This project has no ${pick === 'done' ? 'done' : 'stuck'} status`); return null; }
    const item = await attempt(api<Item>(`/items/${r.id}`, 'PATCH', { values: { [st.id]: label.id }, ...(pick === 'stuck' ? { stuck_note: note ?? '' } : {}) }));
    if (item) setRows((rs) => rs?.map((x) => (x.id === r.id ? { ...x, values: item.values } : x)) ?? null);
    const actual = hoursColumns(r.columns).actual;
    if (item && pick === 'done' && actual && item.values[actual.id] == null) setAskHours({ ...r, values: item.values });
    return item ?? null;
  };

  return (
    <div className="page-pad my-work">
      <h1>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, {user.name.split(' ')[0]}</h1>
      <p className="muted">
        Your week across {boards.length} {boards.length === 1 ? 'project' : 'projects'}
        {rows && <>: <strong className={overdue ? 'overdue' : ''}>{overdue} overdue</strong>, {dueWeek} due by {shortDate(weekEnd)}{confirm.length ? `, ${confirm.length} to confirm for others` : ''}.</>}
      </p>
      <div className="row gap toolbar">
        <label className="row gap-s"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show done tasks</label>
      </div>
      {confirm.length > 0 && (
        <section className="mw-section">
          <h2>To confirm for others <span className="muted small">{confirm.length}</span><span className="muted small"> · Created when another department finished its part</span></h2>
          <ul>
            {confirm.map((h) => (
              <li key={h.id} className="mw-row mw-confirm">
                <span className="gbar" style={{ background: 'var(--accent)' }} />
                <Link href={`/boards/${h.board_id}?item=${h.confirm_item_id ?? h.item_id}`} className="mw-name">{h.ask}</Link>
                <span className="muted small mw-where">{h.board_name}{h.from_user ? ` · from ${userById.get(h.from_user)?.name ?? 'a former member'}` : ''}{h.from_team ? `, ${h.from_team}` : ''}</span>
                <span />
                <span className={`small mw-date ${h.due && h.due < today ? 'overdue' : 'muted'}`}>{h.due ? shortDate(h.due) : ''}</span>
                <span className="mw-actions">
                  <button className="btn ghost" onClick={() => setAnswering(h)} aria-label={`Not right: ${h.ask}`}>Not right</button>
                  <button className="btn" aria-label={`Confirm ${h.ask}`} onClick={async () => {
                    if (await attempt(api(`/handoffs/${h.id}`, 'POST', { answer: 'confirm' }))) { toast('Confirmed. The sending department has been told.'); load(); }
                  }}><Icon name="check" size={14} />Confirm</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {clinics.map((p) => <ClinicWork key={p.board_id} p={p} onChange={load} />)}
      {answering && <NotRightDialog h={answering} onClose={() => setAnswering(null)} onDone={() => { setAnswering(null); load(); }} />}
      {!rows ? <div className="spinner" /> : !visible.length ? (clinics.length ? null : (
        <div className="empty-view">
          <Icon name="check" size={32} />
          <p>Nothing assigned to you{showDone ? '' : ' right now'}. Assign yourself in a Person column and it shows up here.</p>
          {boards[0] && <Link className="btn primary" href={`/boards/${boards[0].id}`}>Open {boards[0].name}</Link>}
        </div>
      )) : buckets.map((bk) => {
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
      {stuck && <StuckDialog row={stuck} onClose={() => setStuck(null)} markStuck={(note) => setStatus(stuck, 'stuck', note)} />}
    </div>
  );
}

function StuckDialog({ row, onClose, markStuck }: { row: Row; onClose: () => void; markStuck: (note: string) => Promise<Item | null> }) {
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="What's in the way?" onClose={onClose}>
      <form className="form-stack" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const item = await markStuck(why.trim());
        if (item) { toast(stuckMessage(item.stuck_told)); onClose(); }
        setBusy(false);
      }}>
        <p className="muted">“{row.name}” will show as stuck. The project owner is told straight away, with your note.</p>
        <label className="pw-label">What do you need?<textarea autoFocus rows={3} maxLength={1000} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. Waiting on sign-off from Finance" /></label>
        <div className="row gap"><span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>Mark stuck</button></div>
      </form>
    </Modal>
  );
}

function NotRightDialog({ h, onClose, onDone }: { h: Handoff; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('');
  return (
    <Modal title="What's not right?" onClose={onClose}>
      <form className="form-stack" onSubmit={async (e) => {
        e.preventDefault();
        if (await attempt(api(`/handoffs/${h.id}`, 'POST', { answer: 'not_right', note }))) { toast('Sent back to the other department'); onDone(); }
      }}>
        <p className="muted">“{h.item_name}” goes back to the team that sent it, marked as stuck, with your note.</p>
        <label className="pw-label">Note<textarea autoFocus rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Only 3 of the 5 signs arrived" /></label>
        <div className="row gap"><span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Send back</button></div>
      </form>
    </Modal>
  );
}

/** A regional manager's or clinic lead's clinic checklist for one project, one block per clinic. */
function ClinicWork({ p, onChange }: { p: ClinicProject; onChange: () => void }) {
  const today = todayStr();
  const [busy, setBusy] = useState('');
  const act = async (itemId: number, clinic: string, state: 'done' | 'confirmed', name: string) => {
    setBusy(`${itemId}|${clinic}`);
    if (await attempt(api(`/items/${itemId}/rollout`, 'POST', { location: clinic, state }))) {
      toast(`${name}: ${state === 'done' ? 'marked done' : 'confirmed'} at ${clinic}`);
      onChange();
    }
    setBusy('');
  };
  const daysLate = (d: string) => Math.round((parseDate(today).getTime() - parseDate(d).getTime()) / 86400000);
  const openClinics = p.clinics.filter((c) => c.steps.length);
  const clear = p.clinics.filter((c) => !c.steps.length);
  return (
    <section className="mw-section mw-clinics" aria-label={`Clinic items, ${p.board_name}`}>
      <h2>Clinic items · {p.board_name} <span className="muted small">{p.role} · {p.clinics.length} {p.clinics.length === 1 ? 'clinic' : 'clinics'}</span></h2>
      <p className="row gap small mw-clinic-sum">
        <span><strong>{p.open} open</strong> across {openClinics.length} {openClinics.length === 1 ? 'clinic' : 'clinics'}{p.late ? <> · <strong className="overdue">{p.late} late</strong></> : ''}</span>
        <Link className="link-btn push" href={`/boards/${p.board_id}?view=rollout`}>Open the region grid</Link>
      </p>
      {openClinics.map((c, n) => (
        <details key={c.name} className="mw-clinic" open={n < 2}>
          <summary><strong>{c.name}</strong><span className="muted small">{c.done} of {c.total} done · {c.steps.length} waiting on you</span></summary>
          <ul>
            {c.steps.map((st) => (
              <li key={st.item_id} className="mw-row mw-clinic-row">
                <span className="gbar" style={{ background: 'var(--accent)' }} />
                <Link href={`/boards/${p.board_id}?item=${st.item_id}`} className="mw-name">{st.name}</Link>
                <span className="muted small mw-where">{st.phase}</span>
                <span />
                <span className={`small mw-date ${st.late ? 'overdue' : 'muted'}`}>
                  {st.action === 'confirm' ? 'Lead marked done' : st.late && st.due ? `${daysLate(st.due)} ${daysLate(st.due) === 1 ? 'day' : 'days'} late` : st.due ? `due ${shortDate(st.due)}` : ''}
                </span>
                <span className="mw-actions">
                  <button className="btn" disabled={busy === `${st.item_id}|${c.name}`} aria-label={`${st.action === 'mark' ? 'Mark done' : 'Confirm'}: ${st.name} at ${c.name}`}
                    onClick={() => act(st.item_id, c.name, st.action === 'mark' ? 'done' : 'confirmed', st.name)}>
                    <Icon name="check" size={14} />{st.action === 'mark' ? 'Mark done' : 'Confirm'}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {clear.length > 0 && <p className="muted small">Nothing waiting on you at {clear.map((c) => `${c.name} (${c.done} of ${c.total})`).join(', ')}.</p>}
    </section>
  );
}
