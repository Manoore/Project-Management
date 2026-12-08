'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CompanyData, CompanyProject } from '@/lib/company';
import { HEALTH } from '@/lib/health';
import { api } from './api';
import { HealthPill } from './board/ProjectOverview';
import { Icon } from './Icon';
import { useApp } from './Shell';
import { shortDate } from './util';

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

/** Every project on one page, grouped by company goal. */
export function CompanyView() {
  const { user } = useApp();
  const [data, setData] = useState<CompanyData | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  useEffect(() => { api<CompanyData>('/company').then(setData).catch((e) => setError(e.message)); }, []);

  if (error) return <div className="page-pad"><p className="form-error">{error}</p></div>;
  if (!data) return <div className="center-screen"><div className="spinner" /></div>;
  const t = data.totals;
  const keep = (p: CompanyProject) => {
    if (filter === 'all') return p.health.status !== 'done';
    if (filter === 'overdue') return p.health.overdue > 0;
    if (filter === 'stuck') return p.health.blocked > 0;
    return p.health.status === filter;
  };
  const stats: { id: Filter; n: number; label: string; hint: string; color?: string }[] = [
    { id: 'all', n: t.active, label: 'Active projects', hint: `Across ${t.goals} company ${t.goals === 1 ? 'goal' : 'goals'}` },
    { id: 'on_track', n: t.on_track, label: 'On track', hint: 'Tasks on plan', color: HEALTH.on_track.color },
    { id: 'at_risk', n: t.at_risk, label: 'At risk', hint: 'Slipping, can still recover', color: HEALTH.at_risk.color },
    { id: 'behind', n: t.behind, label: 'Behind', hint: 'Will miss its date', color: HEALTH.behind.color },
    { id: 'overdue', n: t.overdue, label: 'Tasks overdue', hint: 'All departments' },
    { id: 'stuck', n: t.stuck, label: 'Tasks stuck', hint: 'Someone needs help' },
  ];

  return (
    <div className="page-pad company">
      <h1>Company view</h1>
      <p className="muted">Every project on one page, grouped by company goal. Status comes from the tasks, not from a meeting.</p>
      <div className="co-stats">
        {stats.map((s) => (
          <button key={s.id} className={`co-stat ${filter === s.id ? 'on' : ''}`} onClick={() => setFilter(filter === s.id && s.id !== 'all' ? 'all' : s.id)} aria-pressed={filter === s.id}>
            <strong style={s.color ? { color: s.color } : undefined}>{s.n}</strong>
            <span className="co-stat-label">{s.label}</span>
            <span className="muted small">{s.hint}</span>
          </button>
        ))}
        <Link href="/handoffs" className="co-stat">
          <strong>{t.handoffs}</strong><span className="co-stat-label">Handoffs waiting</span><span className="muted small">One team done, next to confirm</span>
        </Link>
      </div>

      <div className="co-layout">
        <div className="co-main">
          {filter !== 'all' && (
            <p className="co-filter">Showing: <strong>{FILTER_TEXT[filter]}</strong> <button className="link-btn" onClick={() => setFilter('all')}>Show all</button></p>
          )}
          {data.goals.map((g) => {
            const list = g.projects.filter(keep);
            if (!list.length) return null;
            return (
              <section key={g.name} className="co-goal">
                <header><h2>{g.name}</h2><span className="muted small">{list.length} {list.length === 1 ? 'project' : 'projects'}</span></header>
                <table className="admin-table co-table">
                  <thead><tr><th>Project and owner</th><th>Status</th><th>Progress</th><th>Success measure</th><th>Next date</th></tr></thead>
                  <tbody>
                    {list.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <Link href={`/boards/${p.id}?view=overview`} className="co-name">{p.name}</Link>
                          <span className="muted small">{[p.owner, p.department].filter(Boolean).join(' · ') || p.workspace}</span>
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
          {!data.goals.some((g) => g.projects.some(keep)) && <p className="muted">No projects match.</p>}
          {user.role === 'admin' && data.totals.goals === 0 && (
            <p className="muted small">Tip: add your company goals in <Link href="/admin?tab=lists">Admin → Dropdown lists</Link>, then pick one on each project&apos;s Overview tab.</p>
          )}

          <section className="co-goal">
            <header><h2>By department</h2></header>
            <table className="admin-table">
              <thead><tr><th>Department</th><th className="right">Projects</th><th className="right">Open tasks</th><th className="right">Overdue</th><th className="right">Stuck</th><th className="right">Behind</th></tr></thead>
              <tbody>
                {data.departments.map((d) => (
                  <tr key={d.name}>
                    <td><strong>{d.name}</strong></td><td className="right">{d.projects}</td><td className="right">{d.open}</td>
                    <td className={`right ${d.overdue ? 'overdue' : ''}`}>{d.overdue}</td>
                    <td className={`right ${d.stuck ? 'overdue' : ''}`}>{d.stuck}</td>
                    <td className="right">{d.behind}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <aside className="co-side">
          <h2><Icon name="bell" size={15} />Needs attention</h2>
          <p className="muted small">The things you would otherwise ask about.</p>
          {data.attention.length === 0 ? <p className="muted">Nothing needs you right now.</p> : (
            <ul className="co-attention">
              {data.attention.slice(0, 12).map((a, i) => (
                <li key={i}>
                  <span className="co-kind" style={{ color: ATTENTION[a.kind].color }}>{ATTENTION[a.kind].label}</span>
                  <Link href={a.href}>{a.title}</Link>
                  <span className="muted small">{a.detail}</span>
                </li>
              ))}
            </ul>
          )}
          {data.attention.length > 12 && <p className="muted small">And {data.attention.length - 12} more.</p>}
        </aside>
      </div>
    </div>
  );
}
