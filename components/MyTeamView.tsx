'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { reportsUnder } from '@/lib/org';
import { ANY_OPEN, ANY_STUCK, countTasks, NO_TASK_FILTER, type ListedTask, type TaskFilter } from '@/lib/task-list';
import { FINISHED_DAYS, type TeamData, type TeamPerson } from '@/lib/team';
import { loadLevel } from '@/lib/workload';
import { api } from './api';
import { Avatar } from './cells';
import { useApp } from './Shell';
import { TaskTable, useTaskFilter } from './TaskTable';
import { LEVEL } from './TeamsView';
import { diffDays, todayStr } from './util';

type Scope = 'direct' | 'org' | 'all';
const SCOPE_KEY = 'loomwork.team-scope';
const ATTENTION = 6;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** A manager's page: what is late or stuck in the team, how each person is doing, and every task behind it. */
export function MyTeamView() {
  const { user, users, userById } = useApp();
  const direct = users.filter((u) => u.manager_id === user.id && u.id !== user.id).length;
  const under = reportsUnder(users, user.id).size;
  const scopes: { id: Scope; label: string }[] = [
    ...(direct ? [{ id: 'direct' as const, label: `Reports to me (${direct})` }] : []),
    ...(under > direct ? [{ id: 'org' as const, label: `Everyone under me (${under})` }] : []),
    ...(user.role === 'admin' ? [{ id: 'all' as const, label: `Whole company (${users.length})` }] : []),
  ];
  const [picked, setPicked] = useState<Scope | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { setPicked(sessionStorage.getItem(SCOPE_KEY) as Scope | null); setReady(true); }, []);
  const scope = scopes.find((s) => s.id === picked)?.id ?? scopes[0]?.id;
  const [data, setData] = useState<TeamData | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useTaskFilter('loomwork.team-filter');
  const listRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!ready || !scope) return;
    // A slow answer for the scope picked before must not replace this one.
    let live = true;
    setData(null); setError('');
    api<TeamData>(`/team?scope=${scope}`).then((d) => { if (live) setData(d); }, (e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [ready, scope]);
  const show = useCallback((patch: Partial<TaskFilter>) => {
    setFilter({ ...NO_TASK_FILTER, ...patch });
    listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    listRef.current?.focus({ preventScroll: true });
  }, [setFilter]);

  if (!scope) return (
    <div className="page-pad"><h1>My team</h1><p className="muted">Nobody reports to you yet. An admin sets who reports to whom in Admin → Members, and their tasks then show up here.</p></div>
  );
  const pickScope = (s: Scope) => { sessionStorage.setItem(SCOPE_KEY, s); setPicked(s); setFilter({ ...filter, person: '' }); };
  return (
    <div className="page-pad teams my-team">
      <div className="row gap teams-head">
        <h1>My team</h1>
        {scopes.length > 1 && (
          <div className="seg push" role="group" aria-label="Whose tasks">
            {scopes.map((s) => <button key={s.id} className={s.id === scope ? 'on' : ''} aria-pressed={s.id === scope} onClick={() => pickScope(s.id)}>{s.label}</button>)}
          </div>
        )}
      </div>
      <p className="muted">What is late or stuck, how each person is doing, and every task behind it. Click any number to list its tasks below.</p>
      {error ? <p className="form-error">{error}</p> : !data ? <div className="spinner" /> : <Team data={data} show={show} />}
      {data && (
        <section className="team-list" ref={listRef} tabIndex={-1} aria-label="Team tasks">
          <h2>{filter.person ? `${userById.get(Number(filter.person))?.name ?? 'Former member'}'s tasks` : 'Team tasks'}</h2>
          <p className="muted small">Finished work goes back {FINISHED_DAYS} days.</p>
          <TaskTable tasks={data.tasks} filter={filter} onFilter={setFilter} people={data.people} empty="Nobody in this team has a task yet." />
        </section>
      )}
    </div>
  );
}

function Team({ data, show }: { data: TeamData; show: (f: Partial<TaskFilter>) => void }) {
  const { userById } = useApp();
  const today = todayStr();
  const total = countTasks(data.tasks, today);
  const clinics = total.clinicOpen > 0;
  const rows = data.people.map((p) => ({ p, c: countTasks(data.tasks.filter((t) => t.people.includes(p.id)), today) }))
    .sort((a, b) => b.c.overdue + b.c.stuck - (a.c.overdue + a.c.stuck) || b.c.open - a.c.open || a.p.name.localeCompare(b.p.name));
  const most = Math.max(1, ...rows.map((r) => r.c.open));
  // Stuck first, since those wait on someone else, then the longest overdue.
  const urgent = data.tasks.filter((t) => t.kind !== 'clinic' && (t.stuck || t.overdue))
    .sort((a, b) => Number(b.stuck) - Number(a.stuck) || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
  const inTeam = new Set(data.people.map((p) => p.id));
  const who = (t: ListedTask) => t.people.filter((id) => inTeam.has(id)).map((id) => userById.get(id)?.name).filter(Boolean).join(', ');
  const own = { kind: 'own' as const };
  const tiles: { n: number; label: string; hint: string; f: Partial<TaskFilter>; warn?: boolean }[] = [
    { n: total.overdue, label: 'Overdue', hint: 'Open past the due date', f: { ...own, date: 'overdue' }, warn: true },
    { n: total.stuck, label: 'Stuck', hint: 'Waiting on help', f: { ...own, status: ANY_STUCK }, warn: true },
    { n: total.week, label: 'Due this week', hint: 'Today to Sunday', f: { ...own, date: 'week' } },
    { n: total.open, label: 'Open', hint: `${data.people.length} ${data.people.length === 1 ? 'person' : 'people'}`, f: { ...own, status: ANY_OPEN } },
    { n: total.finished, label: 'Finished', hint: 'In the last 7 days', f: { ...own, date: 'done7' } },
  ];
  const count = (p: TeamPerson, n: number, what: string, f: Partial<TaskFilter>, warn = false) => (
    <td className="right">{n ? <button className={`count-btn ${warn ? 'overdue' : ''}`} aria-label={`${p.name}, ${what}: ${n}`} onClick={() => show({ ...own, ...f, person: String(p.id) })}>{n}</button> : <span className="muted">0</span>}</td>
  );

  return (
    <>
      <div className="co-stats team-tiles">
        {tiles.map((t) => (
          <button key={t.label} className="co-stat" onClick={() => show(t.f)}>
            <strong className={t.warn && t.n ? 'overdue' : ''}>{t.n}</strong><span className="co-stat-label">{t.label}</span><span className="muted small">{t.hint}</span>
          </button>
        ))}
      </div>
      <section className="co-goal" aria-label="Needs attention">
        <header><h2>Needs attention</h2><span className="muted small">Stuck first, then the longest overdue</span></header>
        {!urgent.length ? <p className="muted">Nothing is overdue or stuck.</p> : (
          <ul className="team-urgent">
            {urgent.slice(0, ATTENTION).map((t) => (
              <li key={t.key}>
                <span className="team-flags">{t.stuck && <span className="team-flag stuck">Stuck</span>}{t.overdue && <span className="team-flag">{days(diffDays(t.due!, today))} late</span>}</span>
                <span><Link href={`/boards/${t.board_id}?item=${t.id}`} className="mw-name">{t.name}</Link>{t.stuck_note && <span className="small task-sub">Needs: {t.stuck_note}</span>}</span>
                <span className="muted small">{who(t)} · {t.board_name}</span>
              </li>
            ))}
          </ul>
        )}
        {urgent.length > ATTENTION && <p className="muted small">{urgent.length - ATTENTION} more. Open them from Overdue and Stuck above.</p>}
      </section>
      <section className="co-goal" aria-label="People">
        <header><h2>People</h2><span className="muted small">Most overdue and stuck first</span>
          <span className="push legend-inline"><span><i className="tb-late" />Overdue</span><span><i className="tb-week" />Due this week</span><span><i className="tb-later" />Later or no date</span></span>
        </header>
        <div className="assign-scroll">
          <table className="admin-table team-people">
            <thead><tr><th>Person</th><th>Open tasks</th><th className="right">Overdue</th><th className="right">Stuck</th><th className="right">Due this week</th><th className="right">Finished, 7 days</th>{clinics && <th className="right">Clinic items</th>}<th className="right">Hours this week</th></tr></thead>
            <tbody>
              {rows.map(({ p, c }) => {
                const level = LEVEL[loadLevel(p.planned, p.hours_per_week)];
                return (
                  <tr key={p.id}>
                    <td><span className="row gap"><Avatar user={userById.get(p.id)} size={26} /><span>
                      <button className="link-btn team-name" onClick={() => show({ person: String(p.id) })} aria-label={`All of ${p.name}'s tasks`}>{p.name}</button>
                      <span className="muted small task-sub">{p.department || 'No department'}</span></span></span></td>
                    <td>
                      <button className="team-open" disabled={!c.open} onClick={() => show({ ...own, status: ANY_OPEN, person: String(p.id) })}
                        title={`${c.overdue} overdue, ${c.week} due this week, ${c.later} later or no date`} aria-label={`${p.name}, open: ${c.open}. ${c.overdue} overdue, ${c.week} due this week, ${c.later} later or no date`}>
                        <span className="team-bar" style={{ width: `${(c.open / most) * 100}%` }}>
                          {c.overdue > 0 && <i className="tb-late" style={{ flexGrow: c.overdue }} />}{c.week > 0 && <i className="tb-week" style={{ flexGrow: c.week }} />}{c.later > 0 && <i className="tb-later" style={{ flexGrow: c.later }} />}
                        </span>
                        <span>{c.open}</span>
                      </button>
                    </td>
                    {count(p, c.overdue, 'overdue', { date: 'overdue' }, true)}
                    {count(p, c.stuck, 'stuck', { status: ANY_STUCK }, true)}
                    {count(p, c.week, 'due this week', { date: 'week' })}
                    {count(p, c.finished, 'finished in the last 7 days', { date: 'done7' })}
                    {clinics && <td className="right">{c.clinicOpen ? <button className="count-btn" onClick={() => show({ kind: 'clinic', person: String(p.id) })} aria-label={`${p.name}, clinic items: ${c.clinicOpen}, ${c.clinicLate} late`}>{c.clinicOpen}{c.clinicLate > 0 && <span className="overdue small"> · {c.clinicLate} late</span>}</button> : <span className="muted">0</span>}</td>}
                    <td className="right"><span className="team-hours" style={{ background: level.bg, color: level.color }} title={level.label}>{p.planned} of {p.hours_per_week} hr</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted small">A task shared by two people counts for each of them here, and once in the totals above. Hours come from the Est. hours on tasks due this week or overdue.</p>
      </section>
    </>
  );
}
