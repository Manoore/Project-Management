'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { NO_STATUS } from '@/lib/assignments';
import { ANY_OPEN, ANY_STUCK, DATE_PICKS, fitsFilter, isNarrowed, NO_TASK_FILTER, WHEN, type DatePick, type ListedTask, type TaskFilter, type TaskKind } from '@/lib/task-list';
import { AvatarStack, LabelPill } from './cells';
import { FilterPick } from './Filters';
import { Icon } from './Icon';
import { SubtaskList } from './SubtaskList';
import { useApp } from './Shell';
import { shortDate, todayStr } from './util';

type SortKey = 'name' | 'project' | 'status' | 'priority' | 'due';
const PAGE = 100;

/** A task filter kept for the visit, so opening a task and coming back does not lose the view. */
export function useTaskFilter(key: string) {
  const [filter, setFilter] = useState<TaskFilter>(NO_TASK_FILTER);
  useEffect(() => { try { setFilter({ ...NO_TASK_FILTER, ...JSON.parse(sessionStorage.getItem(key) || '{}') }); } catch { /* start with no filter */ } }, [key]);
  const set = (next: TaskFilter) => { setFilter(next); sessionStorage.setItem(key, JSON.stringify(next)); };
  return [filter, set] as const;
}

/** Tasks as a filterable, sortable table. `people` adds the person filter and column, for a manager's team. */
export function TaskTable({ tasks, filter, onFilter, people, empty }: {
  tasks: ListedTask[]; filter: TaskFilter; onFilter: (f: TaskFilter) => void; people?: { id: number; name: string }[]; empty: string;
}) {
  const { statusLabels, priorityLabels, userById } = useApp();
  const [sort, setSort] = useState<{ by: SortKey; up: boolean } | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const today = todayStr();
  const narrow = (patch: Partial<TaskFilter>) => onFilter({ ...filter, ...patch });
  useEffect(() => setLimit(PAGE), [filter, sort]);

  const rankIn = (labels: { label: string }[]) => (s: string) => { const i = labels.findIndex((l) => l.label === s); return !s || s === NO_STATUS ? 999 : i < 0 ? 500 : i; };
  const statusRank = rankIn(statusLabels), priorityRank = rankIn(priorityLabels);
  // Each dropdown offers only what is in the list, plus whatever is picked now.
  const choices = useMemo(() => {
    const uniq = (v: string[], picked: string) => [...new Set(picked && !picked.startsWith('*') ? [...v, picked] : v)].filter(Boolean);
    const names = new Map(tasks.map((t) => [String(t.board_id), t.board_name]));
    return {
      status: uniq(tasks.map((t) => t.status), filter.status), priority: uniq(tasks.map((t) => t.priority), filter.priority),
      clinic: uniq(tasks.flatMap((t) => t.clinics), filter.clinic).sort(),
      project: uniq([...names.keys()], filter.project).map((id) => ({ value: id, label: names.get(id) ?? 'Another project' })).sort((a, b) => a.label.localeCompare(b.label)),
    };
  }, [tasks, filter.status, filter.priority, filter.clinic, filter.project]);
  const same = (s: string) => ({ value: s, label: s });

  const fitting = tasks.filter((t) => fitsFilter(t, filter, today));
  const shown = fitting.filter((t) => !filter.when || t.when === filter.when);
  const byDue = (a: ListedTask, b: ListedTask) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.name.localeCompare(b.name);
  const order = (list: ListedTask[]) => [...list].sort((a, b) => {
    if (!sort) return a.done && b.done ? (b.done_on ?? '').localeCompare(a.done_on ?? '') || byDue(a, b) : byDue(a, b);
    const c = sort.by === 'due' ? byDue(a, b) : sort.by === 'name' ? a.name.localeCompare(b.name) : sort.by === 'project' ? a.board_name.localeCompare(b.board_name)
      : sort.by === 'status' ? statusRank(a.status) - statusRank(b.status) || a.status.localeCompare(b.status)
      : priorityRank(a.priority) - priorityRank(b.priority) || a.priority.localeCompare(b.priority);
    return (sort.up ? c : -c) || byDue(a, b);
  });
  // Sorted by a column, the list is one run; otherwise it reads current, then future, then past.
  const sections = sort ? [{ id: 'all', label: '', hint: '', list: order(shown) }] : WHEN.map((w) => ({ ...w, list: order(shown.filter((t) => t.when === w.id)) })).filter((s) => s.list.length);
  let room = limit;
  // On a person's own list, who has a task only matters for other people's subtasks.
  const assigned = !!people || filter.kind === 'delegated';
  const cols = assigned ? 6 : 5;
  const splits: { id: '' | TaskKind; label: string; hint: string }[] = [
    { id: '', label: 'Assigned to me', hint: 'Your tasks and your subtasks' }, { id: 'task', label: 'My tasks', hint: 'Whole tasks assigned to you' },
    { id: 'subtask', label: 'My subtasks', hint: 'Subtasks assigned to you, on anyone\'s task' }, { id: 'delegated', label: 'Others\' subtasks', hint: 'Subtasks of your tasks that someone else has, or nobody yet' },
    ...(tasks.some((t) => t.kind === 'clinic') ? [{ id: 'clinic' as const, label: 'Clinic items', hint: 'Waiting on you at a clinic' }] : []),
  ];
  const head = (by: SortKey, label: string) => (
    <th aria-sort={sort?.by === by ? (sort.up ? 'ascending' : 'descending') : 'none'}>
      <button className="th-sort" onClick={() => setSort(sort?.by !== by ? { by, up: true } : sort.up ? { by, up: false } : null)}>{label}{sort?.by === by && <span aria-hidden="true">{sort.up ? ' ↑' : ' ↓'}</span>}</button>
    </th>
  );

  if (!tasks.length) return <div className="empty-view"><Icon name="check" size={32} /><p>{empty}</p></div>;
  const hasClinicItems = tasks.some((t) => t.kind === 'clinic');
  return (
    <>
      {!people && (
        <div className="row gap task-split">
          <div className="seg" role="group" aria-label="Whose work">
            {splits.map((s) => <button key={s.id} title={s.hint} className={filter.kind === s.id ? 'on' : ''} aria-pressed={filter.kind === s.id} onClick={() => narrow({ kind: s.id })}>
              {s.label} <span className="split-n">{tasks.filter((t) => fitsFilter(t, { ...filter, kind: s.id }, today)).length}</span></button>)}
          </div>
          <span className="muted small">{splits.find((s) => s.id === filter.kind)?.hint}</span>
        </div>
      )}
      <div className="tabs task-when" role="group" aria-label="When">
        {[{ id: '' as const, label: 'All', hint: 'Everything' }, ...WHEN].map((w) => (
          <button key={w.id} className={`tab ${filter.when === w.id ? 'active' : ''}`} aria-pressed={filter.when === w.id} title={w.hint} onClick={() => narrow({ when: w.id })}>
            {w.label} <span className="muted small">{fitting.filter((t) => !w.id || t.when === w.id).length}</span>
          </button>
        ))}
      </div>
      <div className="filter-bar week-filter no-print" role="group" aria-label="Filters">
        <div className="search"><Icon name="search" size={15} /><input placeholder="Find a task" aria-label="Find a task" value={filter.text} onChange={(e) => narrow({ text: e.target.value })} /></div>
        {people && <FilterPick label="Person" all="Everyone" value={filter.person} onChange={(person) => narrow({ person })} options={people.map((p) => ({ value: String(p.id), label: p.name }))} />}
        <FilterPick label="Status" all="All statuses" value={filter.status} onChange={(status) => narrow({ status })}
          options={[{ value: ANY_OPEN, label: 'Anything open' }, { value: ANY_STUCK, label: 'Anything stuck' }, ...choices.status.sort((a, b) => statusRank(a) - statusRank(b)).map(same)]} />
        <FilterPick label="Date" all="Any date" value={filter.date} onChange={(date) => narrow({ date: date as DatePick })} options={DATE_PICKS} />
        {filter.date === 'between' && <span className="row gap-s small">
          <input type="date" aria-label="Due from" value={filter.from} max={filter.to || undefined} onChange={(e) => narrow({ from: e.target.value })} />to
          <input type="date" aria-label="Due to" value={filter.to} min={filter.from || undefined} onChange={(e) => narrow({ to: e.target.value })} />
        </span>}
        <FilterPick label="Project" all="All projects" value={filter.project} onChange={(project) => narrow({ project })} options={choices.project} />
        {choices.priority.length > 0 && <FilterPick label="Priority" all="Any priority" value={filter.priority} onChange={(priority) => narrow({ priority })} options={choices.priority.sort((a, b) => priorityRank(a) - priorityRank(b)).map(same)} />}
        {people && <FilterPick label="Type" all="All types" value={filter.kind} onChange={(kind) => narrow({ kind: kind as TaskFilter['kind'] })}
          options={[...(hasClinicItems || filter.kind === 'own' ? [{ value: 'own', label: 'Tasks and subtasks' }] : []), { value: 'task', label: 'Tasks' }, { value: 'subtask', label: 'Subtasks' }, ...(hasClinicItems || filter.kind === 'clinic' ? [{ value: 'clinic', label: 'Clinic items' }] : [])]} />}
        {choices.clinic.length > 0 && <FilterPick label="Clinic" all="All clinics" value={filter.clinic} onChange={(clinic) => narrow({ clinic })} options={choices.clinic.map(same)} />}
        {isNarrowed(people ? filter : { ...filter, kind: '' }) && <button className="link-btn" onClick={() => onFilter({ ...NO_TASK_FILTER, when: filter.when, kind: people ? '' : filter.kind })}>Clear filters</button>}
        <span className="muted small" role="status">{shown.length} shown</span>
      </div>
      {!shown.length ? (
        <div className="empty-view"><Icon name="filter" size={32} /><p>No tasks match.</p><button className="btn" onClick={() => onFilter(NO_TASK_FILTER)}>Show everything</button></div>
      ) : (
        <div className="assign-scroll">
          <table className="admin-table task-table">
            <thead><tr>{head('name', 'Task')}{assigned && <th>Assigned</th>}{head('project', 'Project')}{head('status', 'Status')}{head('priority', 'Priority')}{head('due', 'Due')}</tr></thead>
            {sections.map((s) => {
              const list = s.list.slice(0, Math.max(0, room));
              room -= list.length;
              if (!list.length) return null;
              return (
                <tbody key={s.id}>
                  {s.label && <tr className="task-section"><th colSpan={cols} scope="rowgroup">{s.label} <span className="muted">{s.list.length} · {s.hint}</span></th></tr>}
                  {list.map((t) => (
                    <tr key={t.key} className="task-row">
                      <td>
                        <Link href={`/boards/${t.board_id}?item=${t.id}`} className="mw-name">{t.name}</Link>
                        {t.kind !== 'task' && <span className="muted small task-sub">{t.kind === 'clinic' ? `Clinic item · ${t.clinics[0]}` : `Subtask${t.parent ? ` of ${t.parent}` : ''}`}</span>}
                        {!!t.subtasks?.length && <SubtaskList task={t.name} subtasks={t.subtasks} open={!people && !t.done} />}
                      </td>
                      {assigned && <td>{people ? <AvatarStack ids={t.people} size={24} /> : <span className="kid-who"><AvatarStack ids={t.people} size={24} />{t.people.map((id) => userById.get(id)?.name ?? 'Former member').join(', ') || <span className="muted">Nobody yet</span>}</span>}</td>}
                      <td>{t.board_name}<span className="muted small task-sub">{t.phase}</span></td>
                      <td>{t.kind === 'clinic' || t.status === NO_STATUS ? <span className="muted small">{t.status}</span> : <LabelPill label={{ id: '', label: t.status, color: t.status_color }} className="tiny" />}</td>
                      <td>{t.priority && <LabelPill label={{ id: '', label: t.priority, color: t.priority_color }} className="tiny" />}</td>
                      <td className="task-due">
                        <span className={t.overdue ? 'overdue' : ''}>{t.due ? shortDate(t.due) : <span className="muted">No date</span>}</span>
                        {t.overdue ? <span className="overdue small task-sub">Overdue</span> : t.done_on ? <span className="muted small task-sub">Finished {shortDate(t.done_on)}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
          {shown.length > limit && <p><button className="btn" onClick={() => setLimit(limit + PAGE)}>Show more ({shown.length - limit} left)</button></p>}
        </div>
      )}
    </>
  );
}
