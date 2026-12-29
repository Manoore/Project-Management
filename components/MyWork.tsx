'use client';
import Link from 'next/link';
import { Fragment, useEffect, useState } from 'react';
import type { Column, Handoff, Item } from '@/lib/types';
import type { ClinicProject } from '@/lib/clinic-week';
import { hoursColumns, isBlockedLabel } from '@/lib/health';
import { NO_STATUS } from '@/lib/assignments';
import { filterClinics, handoffFits, isFiltering, NO_FILTER, taskFits, TO_CONFIRM, TO_MARK, type WeekFilter } from '@/lib/week-filter';
import type { ListedTask } from '@/lib/task-list';
import { MyTasksSwitch } from './AllMyTasks';
import { SubtaskList } from './SubtaskList';
import { FilterPick } from './Filters';
import { HoursPrompt } from './HoursPrompt';
import { api, attempt, stuckMessage, toast } from './api';
import { LabelPill } from './cells';
import { Modal } from './Popover';
import { useApp } from './Shell';
import { addDays, isDone, itemDue, labelOf, parseDate, shortDate, todayStr } from './util';
import { Icon } from './Icon';

type Row = Item & { board_name: string; group_title: string; group_color: string; columns: Column[]; clinics?: string[]; parent_name?: string | null; subtasks?: ListedTask[] };
const FILTER_KEY = 'loomwork.week-filter';

/** The person's week: what is late, what is due today, and what is left before the weekend. */
export function MyWork() {
  const { user, workspaces, userById, statusLabels } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [stuck, setStuck] = useState<Row | null>(null);
  const [askHours, setAskHours] = useState<Row | null>(null);
  const [confirm, setConfirm] = useState<Handoff[]>([]);
  const [answering, setAnswering] = useState<Handoff | null>(null);
  const [clinics, setClinics] = useState<ClinicProject[]>([]);
  const [filter, setFilter] = useState<WeekFilter>(NO_FILTER);
  // Kept for the visit, so opening a task and coming back does not lose the view.
  useEffect(() => { try { setFilter({ ...NO_FILTER, ...JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}') }); } catch { /* start with no filter */ } }, []);
  const narrow = (patch: Partial<WeekFilter>) => {
    const next = { ...filter, ...patch };
    setFilter(next);
    sessionStorage.setItem(FILTER_KEY, JSON.stringify(next));
  };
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
  const statusName = (r: Row) => { const st = statusOf(r); return (st && labelOf(st, r.values[st.id])?.label) || NO_STATUS; };
  const filtering = isFiltering(filter);
  const tasks = (rows ?? []).filter((r) => !confirmIds.has(r.id));
  const listed = tasks.filter((r) => showDone || !isDone(r, statusOf(r)));
  // Picking a finished status shows those tasks without also ticking "Show done tasks".
  const visible = (filter.status ? tasks : listed).filter((r) => taskFits({ name: r.name, board_id: r.board_id, status: statusName(r), clinics: r.clinics ?? [] }, filter));
  const shownConfirm = confirm.filter((h) => handoffFits(h, filter));
  const shownClinics = filterClinics(clinics, filter);
  const steps = (ps: ClinicProject[]) => ps.reduce((n, p) => n + p.open, 0);
  const shownCount = visible.length + shownConfirm.length + steps(shownClinics);

  // Each dropdown offers only what is in this person's week, plus whatever is picked now.
  const options = (values: string[], picked: string) => [...new Set(picked ? [...values, picked] : values)];
  const rank = (s: string) => { const i = statusLabels.findIndex((l) => l.label === s); return s === TO_MARK || s === TO_CONFIRM ? 1000 : s === NO_STATUS ? 999 : i < 0 ? 500 : i; };
  const allSteps = clinics.flatMap((p) => p.clinics.flatMap((c) => c.steps));
  const statusOptions = options([
    ...tasks.map(statusName),
    ...(allSteps.some((s) => s.action === 'mark') ? [TO_MARK] : []),
    ...(confirm.length || allSteps.some((s) => s.action === 'confirm') ? [TO_CONFIRM] : []),
  ], filter.status).sort((a, b) => rank(a) - rank(b));
  const projectNames = new Map([...tasks, ...confirm, ...clinics].map((x) => [String(x.board_id), x.board_name]));
  const projectOptions = options([...projectNames.keys()], filter.project)
    .map((id) => ({ value: id, label: projectNames.get(id) ?? workspaces.flatMap((w) => w.boards).find((b) => String(b.id) === id)?.name ?? 'Another project' }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const clinicOptions = options([...tasks.flatMap((r) => r.clinics ?? []), ...clinics.flatMap((p) => p.clinics.map((c) => c.name))], filter.clinic).sort();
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
    // A subtask also shows under its task, so read the list again.
    if (item && r.parent_id) load();
    const actual = hoursColumns(r.columns).actual;
    if (item && pick === 'done' && actual && item.values[actual.id] == null) setAskHours({ ...r, values: item.values });
    return item ?? null;
  };

  return (
    <div className="page-pad my-work">
      <div className="row gap teams-head"><h1>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, {user.name.split(' ')[0]}</h1><MyTasksSwitch view="week" /></div>
      <p className="muted">
        Your week across {boards.length} {boards.length === 1 ? 'project' : 'projects'}
        {rows && <>: <strong className={overdue ? 'overdue' : ''}>{overdue} overdue</strong>, {dueWeek} due by {shortDate(weekEnd)}{confirm.length ? `, ${confirm.length} to confirm for others` : ''}.</>}
      </p>
      {rows && (filtering || projectNames.size > 0) && (
        <div className="filter-bar week-filter no-print" role="group" aria-label="Filters">
          <div className="search"><Icon name="search" size={15} /><input placeholder="Find a task" aria-label="Find a task" value={filter.task} onChange={(e) => narrow({ task: e.target.value })} /></div>
          <FilterPick label="Status" all="All statuses" value={filter.status} onChange={(status) => narrow({ status })} options={statusOptions.map((s) => ({ value: s, label: s }))} />
          <FilterPick label="Project" all="All projects" value={filter.project} onChange={(project) => narrow({ project })} options={projectOptions} />
          {clinicOptions.length > 0 && <FilterPick label="Clinic" all="All clinics" value={filter.clinic} onChange={(clinic) => narrow({ clinic })} options={clinicOptions.map((c) => ({ value: c, label: c }))} />}
          {filtering && <><button className="link-btn" onClick={() => narrow(NO_FILTER)}>Clear filters</button><span className="muted small" role="status">{shownCount} shown</span></>}
        </div>
      )}
      <div className="row gap toolbar">
        <label className="row gap-s"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show done tasks</label>
      </div>
      {shownConfirm.length > 0 && (
        <section className="mw-section">
          <h2>To confirm for others <span className="muted small">{shownConfirm.length}</span><span className="muted small"> · Created when another department finished its part</span></h2>
          <ul>
            {shownConfirm.map((h) => (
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
      {shownClinics.map((p) => <ClinicWork key={p.board_id} p={p} openAll={filtering} onChange={load} />)}
      {answering && <NotRightDialog h={answering} onClose={() => setAnswering(null)} onDone={() => { setAnswering(null); load(); }} />}
      {!rows ? <div className="spinner" /> : !visible.length ? (shownClinics.length || (filtering && shownCount) ? null : filtering ? (
        <div className="empty-view">
          <Icon name="filter" size={32} />
          <p>Nothing in your week matches these filters.</p>
          <button className="btn" onClick={() => narrow(NO_FILTER)}>Show everything</button>
        </div>
      ) : (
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
                  <Fragment key={r.id}>
                  <li className="mw-row">
                    <span className="gbar" style={{ background: r.group_color }} />
                    <Link href={`/boards/${r.board_id}?item=${r.id}`} className="mw-name">{r.name}{r.parent_name && <span className="muted small"> · Subtask of {r.parent_name}</span>}</Link>
                    <span className="muted small mw-where">{r.board_name} · {r.group_title}</span>
                    {st && <LabelPill label={labelOf(st, r.values[st.id])} className="tiny" />}
                    <span className={`small mw-date ${due && due < today && !done ? 'overdue' : 'muted'}`}>{due ? shortDate(due) : ''}</span>
                    <span className="mw-actions">
                      {!done && <button className="btn ghost" onClick={() => setStuck(r)} aria-label={`I'm stuck on ${r.name}`}>I&apos;m stuck</button>}
                      {!done && <button className="btn" onClick={() => setStatus(r, 'done')} aria-label={`Mark ${r.name} done`}><Icon name="check" size={14} />Done</button>}
                    </span>
                  </li>
                  {!!r.subtasks?.length && <li className="mw-kids"><SubtaskList task={r.name} subtasks={r.subtasks} open={!done} /></li>}
                  </Fragment>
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
function ClinicWork({ p, openAll, onChange }: { p: ClinicProject; openAll: boolean; onChange: () => void }) {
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
        <details key={c.name} className="mw-clinic" open={openAll || n < 2}>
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
