'use client';
import { myOrg } from '@/lib/org';
import { hasFeature } from '@/lib/features';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { loadLevel, type PersonLoad, type WorkloadData, type WorkTask } from '@/lib/workload';
import { HEALTH } from '@/lib/health';
import { api, attempt, toast } from './api';
import { Avatar } from './cells';
import { HealthPill } from './board/ProjectOverview';
import { FilterBar, filterSummary, projectMatches, useFilters, useRegionOf } from './Filters';
import { canOpenHandoffs } from '@/lib/handoff-access';
import { Modal } from './Popover';
import { useApp } from './Shell';
import { shortDate } from './util';

const NO_TEAM = 'No department set';
const MY_ORG = 'My org';

/** The page title and the switch between its two views: hours (who has room) and task counts (who has what). */
export function TeamsHeader({ view }: { view: 'room' | 'tasks' }) {
  return (
    <div className="row gap teams-head">
      <h1>Workload by department</h1>
      <div className="seg push" role="group" aria-label="View">
        <Link href="/teams" className={view === 'room' ? 'on' : ''} aria-current={view === 'room' ? 'page' : undefined}>Who has room</Link>
        <Link href="/teams?view=tasks" className={view === 'tasks' ? 'on' : ''} aria-current={view === 'tasks' ? 'page' : undefined}>Who has what</Link>
      </div>
    </div>
  );
}
export const LEVEL = {
  room: { label: 'Has room', color: '#1f9d6b', bg: '#e3f4ec' },
  full: { label: 'Full', color: '#9a6a00', bg: '#fdf1d8' },
  over: { label: 'Over', color: '#c8333f', bg: '#fbe3e5' },
};

/** One page per team: what the team owes, who has room, and who is overloaded. */
export function TeamsView() {
  const { departments, user, users, userById, reload: reloadApp, handoffAccess } = useApp();
  const org = myOrg(users, user.id);
  const [data, setData] = useState<WorkloadData | null>(null);
  // Opens on the team picked in the Team filter elsewhere; the tabs here don't change that filter.
  const [places, setPlaces] = useFilters();
  const [team, setTeam] = useState('');
  const regionOf = useRegionOf();
  const [drill, setDrill] = useState<{ title: string; tasks: WorkTask[] } | null>(null);
  const load = useCallback(() => api<WorkloadData>('/workload').then(setData).catch((e) => toast(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (!data) return <div className="center-screen"><div className="spinner" /></div>;

  const teams = [...new Set([...departments, ...data.people.map((p) => p.department).filter(Boolean)])];
  if (data.people.some((p) => !p.department)) teams.push(NO_TEAM);
  // A manager can see everyone who reports up to them, across departments.
  // Roles limited to their own org only get the My org tab.
  if (!hasFeature(user, 'everyone')) teams.splice(0, teams.length, MY_ORG);
  else if (org.size > 1) teams.unshift(MY_ORG);
  const active = team || (teams.includes(places.department) ? places.department : teams[0] || NO_TEAM);
  const inTeam = (d: string) => (active === NO_TEAM ? !d : d === active);
  const people = data.people.filter((p) => (active === MY_ORG ? org.has(p.id) : inTeam(p.department)));
  const orgBoards = new Set(people.flatMap((p) => p.openTasks.map((t) => t.board_id)));
  const narrowed = filterSummary(places, ['goal', 'region', 'location']);
  const projects = data.projects.filter((p) => (active === MY_ORG ? orgBoards.has(p.id) || (!!p.owner_id && org.has(p.owner_id)) || (p.phase_owners ?? []).some((id) => org.has(id)) : active === NO_TEAM ? !p.department : p.department === active) && projectMatches(p, { ...places, department: '' }, regionOf));
  const sum = (f: (p: PersonLoad) => number) => people.reduce((s, p) => s + f(p), 0);
  const plannedNow = sum((p) => p.planned[0]);
  const available = sum((p) => p.hours_per_week);
  // A task shared by two people in the department shows once.
  const teamTasks = (f: (p: PersonLoad) => WorkTask[]) => [...new Map(people.flatMap(f).map((t) => [t.id, t])).values()];
  const canEdit = (id: number) => user.role === 'admin' || id === user.id;

  const savePerson = async (p: PersonLoad, patch: { department?: string; hours_per_week?: number }) => {
    if (await attempt(api(`/people/${p.id}`, 'PATCH', patch))) { await load(); reloadApp(); }
  };

  return (
    <div className="page-pad teams">
      <TeamsHeader view="room" />
      <p className="muted">What each department owes, who has room, and who is overloaded, before a new project is handed out.</p>
      <div className="tabs team-tabs" role="tablist">
        {teams.map((t) => <button key={t} role="tab" aria-selected={t === active} className={t === active ? 'tab active' : 'tab'} onClick={() => setTeam(t)}>{t}</button>)}
      </div>
      {!departments.length && user.role === 'admin' && <p className="muted small">Add your departments in <Link href="/admin?tab=lists">Admin → Dropdown lists → Departments</Link>, then put each person in one below.</p>}

      <div className="co-stats team-stats">
        <button className="co-stat" onClick={() => setDrill({ title: `${active}: open tasks`, tasks: teamTasks((p) => p.openTasks) })}><strong>{sum((p) => p.open)}</strong><span className="co-stat-label">Open tasks</span><span className="muted small">Assigned to this department</span></button>
        <button className="co-stat" onClick={() => setDrill({ title: `${active}: overdue tasks`, tasks: teamTasks((p) => p.openTasks.filter((t) => t.overdue)) })}><strong style={{ color: sum((p) => p.overdue) ? HEALTH.behind.color : undefined }}>{sum((p) => p.overdue)}</strong><span className="co-stat-label">Overdue</span><span className="muted small">Still open past the due date</span></button>
        <button className="co-stat" onClick={() => setDrill({ title: `${active}: project hours this week`, tasks: teamTasks((p) => p.tasks[0]) })}><strong>{fmt(plannedNow)} <span className="of">of {fmt(available)} hr</span></strong><span className="co-stat-label">Project hours this week</span><span className="muted small">Planned vs available, whole department</span></button>
        <Link href={canOpenHandoffs(user, handoffAccess) ? '/handoffs' : '/'} className="co-stat"><strong>{sum((p) => p.confirmations)}</strong><span className="co-stat-label">Confirmations waiting</span><span className="muted small">Other departments are waiting on us</span></Link>
      </div>

      <section className="co-goal">
        <header><h2>Who has room</h2><span className="muted small">Planned project hours, next 4 weeks</span>
          <span className="push legend-inline">{Object.values(LEVEL).map((l) => <span key={l.label}><i style={{ background: l.bg, borderColor: l.color }} />{l.label}</span>)}</span>
        </header>
        {people.length === 0 ? <p className="muted">Nobody is in this department yet.</p> : (
          <table className="admin-table co-table load-table">
            <thead><tr>
              <th>Person</th><th>Hours a week for projects</th><th className="right">Open</th><th className="right">Overdue</th>
              {data.weeks.map((w, i) => <th key={w} className="center">{i === 0 ? 'This week' : shortDate(w)}</th>)}
              <th>What it means</th>
            </tr></thead>
            <tbody>
              {people.map((p) => {
                const levels = p.planned.map((h) => loadLevel(h, p.hours_per_week));
                const overWeeks = levels.filter((l) => l === 'over').length;
                return (
                  <tr key={p.id}>
                    <td>
                      <span className="row gap"><Avatar user={userById.get(p.id)} size={26} /><strong>{p.name}</strong></span>
                      {user.role === 'admin' ? (
                        <select className="team-pick" aria-label={`Department for ${p.name}`} value={p.department} onChange={(e) => savePerson(p, { department: e.target.value })}>
                          <option value="">No department</option>{[...new Set([...departments, p.department].filter(Boolean))].map((d) => <option key={d} value={d}>{d}</option>)}
                        </select>
                      ) : <span className="muted small">{p.department || 'No department'}</span>}
                    </td>
                    <td>{canEdit(p.id)
                      ? <HoursInput value={p.hours_per_week} label={`Hours a week for ${p.name}`} onSave={(n) => savePerson(p, { hours_per_week: n })} />
                      : `${fmt(p.hours_per_week)} hr`}</td>
                    <td className="right">{p.open ? <button className="count-btn" onClick={() => setDrill({ title: `${p.name}: open tasks`, tasks: p.openTasks })} aria-label={`${p.name}, open: ${p.open}`}>{p.open}</button> : <span className="muted">0</span>}</td>
                    <td className="right">{p.overdue ? <button className="count-btn overdue" onClick={() => setDrill({ title: `${p.name}: overdue tasks`, tasks: p.openTasks.filter((t) => t.overdue) })} aria-label={`${p.name}, overdue: ${p.overdue}`}>{p.overdue}</button> : <span className="muted">0</span>}</td>
                    {p.planned.map((h, i) => (
                      <td key={i} className="center">
                        <button className="load-cell" style={{ background: LEVEL[levels[i]].bg, color: LEVEL[levels[i]].color }}
                          aria-label={`${p.name}, ${i === 0 ? 'this week' : `week of ${shortDate(data.weeks[i])}`}: ${fmt(h)} hours`}
                          onClick={() => setDrill({ title: `${p.name}: ${i === 0 ? 'this week' : `week of ${shortDate(data.weeks[i])}`}`, tasks: p.tasks[i] })}>
                          {fmt(h)} hr
                        </button>
                      </td>
                    ))}
                    <td className="small">{meaning(levels, overWeeks, p)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="muted small">Each person sets one number: the hours a week they can give to projects. Planned hours come from the Est. hours on their tasks, split between everyone assigned. Overdue work counts in this week. Nobody fills in a timesheet.</p>
      </section>

      <section className="co-goal">
        <header><h2>This department&apos;s projects</h2><span className="muted small">Projects whose department is {active === NO_TEAM ? 'not set' : active}</span>
          <span className="push"><FilterBar show={['goal', 'region', 'location']} filters={places} onChange={setPlaces} onClear={() => setPlaces({ goal: '', region: '', location: '' })} /></span></header>
        {projects.length === 0 && narrowed ? <p className="muted">No projects of this department match {narrowed}.</p> : projects.length === 0 ? <p className="muted">No projects yet. Set the department on a project&apos;s Overview tab.</p> : (
          <table className="admin-table co-table">
            <thead><tr><th>Project</th><th>Status</th><th className="right">Open tasks</th><th className="right">Hours estimated</th><th className="right">Hours so far</th><th>Finished tasks: est. vs actual</th></tr></thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id}>
                  <td><Link className="co-name" href={`/boards/${p.id}?view=overview`}>{p.name}</Link></td>
                  <td><HealthPill status={p.status} /></td>
                  <td className="right"><Link className="count-btn" href={`/boards/${p.id}?only=open`} aria-label={`${p.name}, open tasks: ${p.open}`}>{p.open}</Link></td>
                  <td className="right"><Link className="count-btn" href={`/boards/${p.id}?only=hours`} aria-label={`${p.name}, hours estimated`}>{fmt(p.estimate)}</Link></td>
                  <td className="right"><Link className="count-btn" href={`/boards/${p.id}?only=hours`} aria-label={`${p.name}, hours so far`}>{fmt(p.actual)}</Link></td>
                  <td>{estimateText(p.doneEstimate, p.doneActual)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {drill && (
        <Modal title={drill.title} onClose={() => setDrill(null)}>
          {drill.tasks.length === 0 ? <p className="muted">No tasks here.</p> : (
            <ul className="drill-list">
              {drill.tasks.map((t, i) => (
                <li key={t.id || `hidden-${i}`}>
                  {t.id ? <Link href={`/boards/${t.board_id}?item=${t.id}`} onClick={() => setDrill(null)}>{t.name}</Link> : <span className="muted">{t.name}</span>}
                  <span className="muted small">{t.board_name}</span>
                  <span className={`small ${t.overdue ? 'overdue' : ''}`}>{t.due ? shortDate(t.due) : ''}</span>
                  <strong className="small">{fmt(t.hours)} hr</strong>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </div>
  );
}

function fmt(n: number) { return Number.isInteger(n) ? String(n) : n.toFixed(1); }

function meaning(levels: string[], overWeeks: number, p: PersonLoad) {
  if (!p.hours_per_week) return <span className="muted">Set their project hours to see room</span>;
  if (levels[0] === 'over' && overWeeks >= 2) return <span className="overdue">Over {overWeeks} weeks. Move tasks or add help.</span>;
  if (levels[0] === 'over') return <span className="overdue">Over this week. Move a task before assigning more.</span>;
  if (levels.slice(1).includes('over')) return <span style={{ color: LEVEL.over.color }}>Over later. Plan ahead.</span>;
  if (levels[0] === 'full') return 'On plan, no room for more this week';
  return <span style={{ color: LEVEL.room.color }}>Has room</span>;
}

function estimateText(est: number, act: number) {
  if (!est || !act) return <span className="muted">Too early to say</span>;
  const pct = Math.round(((act - est) / est) * 100);
  if (Math.abs(pct) <= 10) return 'On estimate';
  return pct > 0 ? <span className="overdue">{pct}% over estimate</span> : `${-pct}% under estimate`;
}

function HoursInput({ value, label, onSave }: { value: number; label: string; onSave: (n: number) => void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => { const n = Number(v); if (v.trim() && Number.isFinite(n) && n !== value) onSave(n); else setV(String(value)); };
  return (
    <span className="row gap-s">
      <input className="hours-input" type="number" min={0} max={80} step={0.5} aria-label={label} value={v}
        onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      <span className="muted small">hr</span>
    </span>
  );
}
