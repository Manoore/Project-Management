'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { departmentRows, NO_GOAL, totalsOf, type CompanyData, type CompanyProject } from '@/lib/company';
import { HEALTH } from '@/lib/health';
import { api, attempt } from './api';
import { FilterBar, FilterPick, filterSummary, projectMatches, useFilters, useRegionOf } from './Filters';
import { HealthPill } from './board/ProjectOverview';
import { canOpenHandoffs } from '@/lib/handoff-access';
import { hasFeature } from '@/lib/features';
import { Icon } from './Icon';
import { Modal } from './Popover';
import { useApp } from './Shell';
import { relTime, shortDate } from './util';
import { Avatar } from './cells';
import { myOrg } from '@/lib/org';
import type { User } from '@/lib/types';

type Filter = 'all' | 'on_track' | 'at_risk' | 'behind' | 'overdue' | 'stuck';
const FILTER_TEXT: Record<Filter, string> = {
  all: 'All active projects', on_track: 'On track', at_risk: 'At risk', behind: 'Behind',
  overdue: 'Projects with overdue tasks', stuck: 'Projects with stuck tasks',
};
const ATTENTION: Record<string, { label: string; color: string }> = {
  behind: { label: 'Behind', color: HEALTH.behind.color },
  stuck: { label: 'Stuck', color: '#c8333f' },
  stale: { label: 'No update', color: '#8a63d2' },
  handoff: { label: 'Handoff stuck', color: '#c8333f' },
  no_measure: { label: 'No measure', color: '#f2a93b' },
};

type Metric = 'projects' | 'open' | 'overdue' | 'stuck' | 'behind';
const METRIC: Record<Metric, { label: string; only?: string; count: (p: CompanyProject) => number }> = {
  projects: { label: 'Projects', count: () => 1 },
  open: { label: 'Open tasks', only: 'open', count: (p) => p.health.total - p.health.done },
  overdue: { label: 'Overdue', only: 'overdue', count: (p) => p.health.overdue },
  stuck: { label: 'Stuck', only: 'stuck', count: (p) => p.health.blocked },
  behind: { label: 'Behind', count: (p) => (p.health.status === 'behind' ? 1 : 0) },
};

/** Every project on one page, grouped by department or by person. */
export function CompanyView() {
  const { user, users, userById, handoffAccess, workspaces } = useApp();
  // Departments by default, so the page matches the sidebar; grouping by person is one click away.
  const [groupBy, setGroupBy] = useState<'workspace' | 'person'>('workspace');
  useEffect(() => { if (localStorage.getItem('loomwork.companyGroup') === 'person') setGroupBy('person'); }, []);
  const pickGroup = (g: 'workspace' | 'person') => { setGroupBy(g); localStorage.setItem('loomwork.companyGroup', g); };
  const [data, setData] = useState<CompanyData | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [drill, setDrill] = useState<{ dept: string; metric: Metric } | null>(null);
  const [picked, setPlaces, clearPlaces] = useFilters();
  // This page has no goal filter, so one picked on the report must not narrow it unseen.
  const places = { ...picked, goal: '' };
  const regionOf = useRegionOf();
  const load = () => api<CompanyData>('/company').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  // My org: projects owned by, or with phases or tasks for, the viewer or anyone who reports up to them.
  const org = myOrg(users, user.id);
  // Roles limited to their own org get only that, with no switch; the server has already narrowed the data.
  const everyone = hasFeature(user, 'everyone');
  const hasOrg = org.size > 1 && everyone;
  const [orgOnly, setOrgOnly] = useState(false);
  // One person: projects they own, or have a phase or task in.
  const [person, setPerson] = useState<number | null>(null);

  if (error) return <div className="page-pad"><p className="form-error">{error}</p></div>;
  if (!data) return <div className="center-screen"><div className="spinner" /></div>;
  // Department, region, clinic and person narrow every number on the page, not just the list.
  const fits = (p: CompanyProject) => projectMatches(p, places, regionOf)
    && (!orgOnly || p.people.some((id) => org.has(id)))
    && (person === null || p.people.includes(person));
  // People who own or work on at least one project, for the person filter.
  const involved = new Set(data.goals.flatMap((g) => g.projects.flatMap((p) => p.people)));
  const inProjects = users.filter((u) => involved.has(u.id)).sort((a, b) => a.name.localeCompare(b.name));
  const goals = data.goals.map((g) => ({ ...g, projects: g.projects.filter(fits) })).filter((g) => g.projects.length);
  const all = goals.flatMap((g) => g.projects);
  const ids = new Set(all.map((p) => p.id));
  const narrowed = [filterSummary(places, ['department', 'region', 'location']), orgOnly ? 'My org' : '', person !== null ? userById.get(person)?.name ?? '' : ''].filter(Boolean).join(', ');
  const t = narrowed
    ? { ...totalsOf(all, goals.filter((g) => g.name !== NO_GOAL).length), handoffs: data.handoffBoards.filter((id) => ids.has(id)).length }
    : data.totals;
  const departments = narrowed ? departmentRows(all) : data.departments;
  const attention = narrowed ? data.attention.filter((a) => ids.has(a.board_id)) : data.attention;
  // Sections to show: one per department (in sidebar order), or one per person with every project they own or have work in.
  const sections: { key: string; name: string; color?: string; person?: User; projects: CompanyProject[] }[] = groupBy === 'person'
    ? [...inProjects.filter((u) => person === null || u.id === person).map((u) => ({ key: `p${u.id}`, name: u.name, person: u, projects: all.filter((p) => p.people.includes(u.id)) })),
      { key: 'nobody', name: 'Nobody yet', projects: all.filter((p) => !inProjects.some((u) => p.people.includes(u.id))) }].filter((s) => s.projects.length)
    : workspaces.map((w) => ({ key: `w${w.id}`, name: w.name, color: w.color, projects: all.filter((p) => p.workspace_id === w.id) }))
      .filter((w) => w.projects.length);
  const keep = (p: CompanyProject) => {
    if (filter === 'all') return p.health.status !== 'done';
    if (filter === 'overdue') return p.health.overdue > 0;
    if (filter === 'stuck') return p.health.blocked > 0;
    return p.health.status === filter;
  };
  const inDepts = new Set(all.filter((p) => p.health.status !== 'done').map((p) => p.workspace_id)).size;
  const stats: { id: Filter; n: number; label: string; hint: string; color?: string }[] = [
    { id: 'all', n: t.active, label: 'Active projects', hint: `In ${inDepts} ${inDepts === 1 ? 'department' : 'departments'}` },
    { id: 'on_track', n: t.on_track, label: 'On track', hint: 'Tasks on plan', color: HEALTH.on_track.color },
    { id: 'at_risk', n: t.at_risk, label: 'At risk', hint: 'Slipping, can still recover', color: HEALTH.at_risk.color },
    { id: 'behind', n: t.behind, label: 'Behind', hint: 'Will miss its date', color: HEALTH.behind.color },
    { id: 'overdue', n: t.overdue, label: 'Tasks overdue', hint: narrowed || 'All departments' },
    { id: 'stuck', n: t.stuck, label: 'Tasks stuck', hint: 'Someone needs help' },
  ];

  return (
    <div className="page-pad company">
      <h1>Company view</h1>
      <div className="row between co-intro">
        <p className="muted">{everyone ? 'Every project on one page.' : 'Every project in your org: you and the people under you.'} Status comes from the tasks, not from a meeting.</p>
        <div className="row gap">
          {hasOrg && (
            <div className="seg" role="group" aria-label="Whose projects">
              <button className={!orgOnly ? 'on' : ''} aria-pressed={!orgOnly} onClick={() => setOrgOnly(false)}>Everyone</button>
              <button className={orgOnly ? 'on' : ''} aria-pressed={orgOnly} onClick={() => setOrgOnly(true)}>My org</button>
            </div>
          )}
          <span className="muted small">Group by</span>
          <div className="seg" role="group" aria-label="Group projects by">
            <button className={groupBy === 'workspace' ? 'on' : ''} aria-pressed={groupBy === 'workspace'} onClick={() => pickGroup('workspace')}>Department</button>
            <button className={groupBy === 'person' ? 'on' : ''} aria-pressed={groupBy === 'person'} onClick={() => pickGroup('person')}>Individual</button>
          </div>
        </div>
      </div>
      <FilterBar show={['department', 'region', 'location']} filters={places} onChange={setPlaces} onClear={() => { clearPlaces(); setPerson(null); }} active={person !== null}
        extraDepartments={data.departments.map((d) => d.name).filter((d) => d !== 'No department')}>
        <FilterPick label="Individual" all="Anyone" value={person === null ? '' : String(person)} onChange={(v) => setPerson(v ? Number(v) : null)}
          options={inProjects.map((u) => ({ value: String(u.id), label: u.name }))} />
      </FilterBar>
      <div className="co-stats">
        {stats.map((s) => (
          <button key={s.id} className={`co-stat ${filter === s.id ? 'on' : ''}`} onClick={() => setFilter(filter === s.id && s.id !== 'all' ? 'all' : s.id)} aria-pressed={filter === s.id}>
            <strong style={s.color ? { color: s.color } : undefined}>{s.n}</strong>
            <span className="co-stat-label">{s.label}</span>
            <span className="muted small">{s.hint}</span>
          </button>
        ))}
        {canOpenHandoffs(user, handoffAccess) && hasFeature(user, 'handoffs') && (
          <Link href="/handoffs" className="co-stat">
            <strong>{t.handoffs}</strong><span className="co-stat-label">Handoffs waiting</span><span className="muted small">One department done, next to confirm</span>
          </Link>
        )}
      </div>

      <div className="co-layout">
        <div className="co-main">
          {filter !== 'all' && (
            <p className="co-filter">Showing: <strong>{FILTER_TEXT[filter]}</strong> <button className="link-btn" onClick={() => setFilter('all')}>Show all</button></p>
          )}
          {sections.map((g) => {
            const list = g.projects.filter(keep);
            if (!list.length) return null;
            return (
              <section key={g.key} className="co-goal">
                <header>
                  {g.color && <span className="ws-mark" style={{ background: g.color }}>{g.name[0]?.toUpperCase()}</span>}
                  {g.person && <Avatar user={g.person} size={24} />}
                  <h2>{g.name}</h2><span className="muted small">{list.length} {list.length === 1 ? 'project' : 'projects'}</span>
                </header>
                <table className="admin-table co-table">
                  <thead><tr><th>Project and owner</th><th>Status</th><th>Progress</th><th>Success measure</th><th>Next date</th></tr></thead>
                  <tbody>
                    {list.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <Link href={`/boards/${p.id}?view=overview`} className="co-name">{p.name}</Link>
                          <span className="muted small">{[p.owner, p.department, groupBy === 'person' ? p.workspace : ''].filter(Boolean).join(' · ')}</span>
                        </td>
                        <td><HealthPill status={p.health.status} />{p.health.reasons[0] && <span className="muted small co-reason">{p.health.reasons[0]}</span>}</td>
                        <td>
                          <div className="ov-mini co-bar"><div style={{ width: `${Math.round(p.health.progress * 100)}%`, background: HEALTH[p.health.status].color }} /></div>
                          <span className="muted small">{p.health.done} of {p.health.total} tasks done</span>
                        </td>
                        <td>
                          {p.measure ? (
                            <>
                              <span className="co-measure">{p.measure.name}</span>
                              <span className={`small ${p.measure.stale ? 'overdue' : 'muted'}`}>
                                {p.measure.target && `Goal ${p.measure.target}`}{p.measure.current && ` · now ${p.measure.current}`}{p.measure.stale && ' · needs update'}
                              </span>
                              {p.measureCount > 1 && <span className="muted small">+{p.measureCount - 1} more</span>}
                            </>
                          ) : <Link href={`/boards/${p.id}?view=overview`} className="small overdue">Add a success measure</Link>}
                        </td>
                        <td>{p.health.nextDate ? <><strong>{shortDate(p.health.nextDate)}</strong><span className="muted small">{p.health.nextLabel}</span></> : <span className="muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            );
          })}
          {!sections.some((g) => g.projects.some(keep)) && <p className="muted">{narrowed ? `No projects match these filters (${narrowed}). Region and clinic look at the locations picked on each project's Rollout tab.` : 'No projects match.'}</p>}
          <section className="co-goal">
            <header><h2>By department</h2></header>
            <table className="admin-table">
              <thead><tr><th>Department</th><th className="right">Projects</th><th className="right">Open tasks</th><th className="right">Overdue</th><th className="right">Stuck</th><th className="right">Behind</th></tr></thead>
              <tbody>
                {departments.map((d) => {
                  // Every number opens the projects behind it, and from there the tasks.
                  const n = (metric: Metric, v: number, warn = false) => (
                    <td className="right">{v ? <button className={`count-btn ${warn ? 'overdue' : ''}`} aria-label={`${d.name}: ${v} ${METRIC[metric].label.toLowerCase()}`}
                      onClick={() => setDrill({ dept: d.name, metric })}>{v}</button> : <span className="muted">0</span>}</td>
                  );
                  return (
                    <tr key={d.name}>
                      <td><strong>{d.name}</strong></td>
                      {n('projects', d.projects)}{n('open', d.open)}{n('overdue', d.overdue, true)}{n('stuck', d.stuck, true)}{n('behind', d.behind)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>

        {drill && (() => {
          const m = METRIC[drill.metric];
          const list = all.filter((p) => (p.department || 'No department') === drill.dept).map((p) => ({ p, v: m.count(p) })).filter((x) => x.v > 0);
          return (
            <Modal title={`${drill.dept}: ${m.label.toLowerCase()}`} onClose={() => setDrill(null)}>
              <table className="admin-table">
                <thead><tr><th>Project</th><th>Health</th>{m.only !== undefined && <th className="right">{m.label}</th>}<th /></tr></thead>
                <tbody>
                  {list.map(({ p, v }) => (
                    <tr key={p.id}>
                      <td><strong>{p.name}</strong><br /><span className="muted small">{p.workspace}</span></td>
                      <td><HealthPill status={p.health.status} /></td>
                      {m.only !== undefined && <td className="right">{v}</td>}
                      <td className="right"><Link className="link-btn" href={m.only ? `/boards/${p.id}?only=${m.only}` : `/boards/${p.id}?view=overview`}>{m.only ? 'See tasks →' : 'Open →'}</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Modal>
          );
        })()}

        <aside className="co-side">
          <h2><Icon name="bell" size={15} />Needs attention</h2>
          <p className="muted small">The things you would otherwise ask about.</p>
          {attention.length === 0 ? <p className="muted">Nothing needs you right now.</p> : (
            <ul className="co-attention">
              {attention.slice(0, 12).map((a, i) => (
                <li key={i}>
                  <span className="co-kind" style={{ color: ATTENTION[a.kind].color }}>{ATTENTION[a.kind].label}</span>
                  <Link href={a.href}>{a.title}</Link>
                  <span className="muted small">{a.detail}</span>
                </li>
              ))}
            </ul>
          )}
          {attention.length > 12 && <p className="muted small">And {attention.length - 12} more.</p>}
        </aside>
      </div>
    </div>
  );
}
