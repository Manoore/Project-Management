'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { NO_GOAL, type MyProject } from '@/lib/company';
import { HEALTH } from '@/lib/health';
import { api } from './api';
import { HealthPill } from './board/ProjectOverview';
import { useApp } from './Shell';
import { shortDate } from './util';
import { myOrg } from '@/lib/org';

type Show = 'all' | 'owned' | 'watching' | 'overdue' | 'attention';

/** The projects you own, have tasks in or watch, laid out like Company view. Everyone sees this page. */
export function MyProjectsView() {
  const { user, users } = useApp();
  const [projects, setProjects] = useState<MyProject[] | null>(null);
  const [error, setError] = useState('');
  const [show, setShow] = useState<Show>('all');
  // Managers can widen the page to everyone who reports up to them.
  const orgSize = myOrg(users, user.id).size - 1;
  const [org, setOrg] = useState(false);
  useEffect(() => {
    setProjects(null);
    api<{ projects: MyProject[] }>(`/my-projects${org ? '?scope=org' : ''}`).then((r) => setProjects(r.projects), (e) => setError(e.message));
  }, [org]);

  if (error) return <div className="page-pad"><p className="form-error">{error}</p></div>;
  if (!projects) return <div className="center-screen"><div className="spinner" /></div>;

  const sum = (f: (p: MyProject) => number) => projects.reduce((s, p) => s + f(p), 0);
  const needs = (p: MyProject) => p.health.status === 'behind' || p.health.status === 'at_risk';
  const list = projects.filter((p) => show === 'all' || (show === 'owned' ? p.owned : show === 'watching' ? p.watching : show === 'overdue' ? p.mine.overdue > 0 : needs(p)));
  const stats: { id: Show; n: number; label: string; hint: string; warn?: boolean }[] = [
    { id: 'all', n: projects.length, label: org ? 'My org\'s projects' : 'My projects', hint: org ? `You and ${orgSize} ${orgSize === 1 ? 'person' : 'people'} under you` : 'You own, work on or watch them' },
    { id: 'owned', n: projects.filter((p) => p.owned).length, label: org ? 'Owned by my org' : 'I own', hint: org ? 'A project or a phase is owned by your org' : 'You own the project or a phase in it' },
    { id: 'watching', n: projects.filter((p) => p.watching).length, label: 'Watching', hint: 'Projects you follow' },
    { id: 'overdue', n: sum((p) => p.mine.overdue), label: org ? 'Overdue in my org' : 'My overdue tasks', hint: `${sum((p) => p.mine.open)} open tasks on ${org ? 'your org' : 'me'}`, warn: sum((p) => p.mine.overdue) > 0 },
    { id: 'attention', n: projects.filter(needs).length, label: 'Need attention', hint: 'At risk or behind' },
  ];

  return (
    <div className="page-pad company">
      <div className="row between"><h1>My projects</h1>
        {orgSize > 0 && (
          <div className="seg" role="group" aria-label="Whose projects">
            <button className={!org ? 'on' : ''} aria-pressed={!org} onClick={() => setOrg(false)}>Just me</button>
            <button className={org ? 'on' : ''} aria-pressed={org} onClick={() => setOrg(true)}>My org ({orgSize})</button>
          </div>
        )}
      </div>
      <p className="muted co-intro">Hi {user.name.split(' ')[0]}. These are the projects you own, have tasks in or watch. Status comes from the tasks.</p>
      <div className="co-stats my-stats">
        {stats.map((s) => (
          <button key={s.id} className={`co-stat ${show === s.id ? 'on' : ''}`} aria-pressed={show === s.id} onClick={() => setShow(show === s.id ? 'all' : s.id)}>
            <strong className={s.warn ? 'overdue' : ''}>{s.n}</strong><span className="co-stat-label">{s.label}</span><span className="muted small">{s.hint}</span>
          </button>
        ))}
      </div>
      {projects.length === 0 ? (
        <section className="co-goal empty-mine">
          <h2>No projects yet</h2>
          <p className="muted">When someone makes you a project owner or gives you a task, or you click Watch on a project, it shows up here.{user.role !== 'viewer' && ' You can also start one with New project in the sidebar.'}</p>
          <p><Link href="/help">How projects work →</Link></p>
        </section>
      ) : (
        <section className="co-goal">
          <table className="admin-table co-table">
            <thead><tr><th>Project</th><th>Status</th><th>Progress</th><th className="right">My tasks</th><th>Next date</th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/boards/${p.id}?view=overview`} className="co-name">{p.name}</Link>
                    <span className="muted small">{[p.owned && !org ? 'You own it' : p.owner && `Owner: ${p.owner}`, p.watching && !p.owned ? 'Watching' : '', p.workspace, p.goal === NO_GOAL ? '' : p.goal].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td><HealthPill status={p.health.status} />{p.health.reasons[0] && <span className="muted small co-reason">{p.health.reasons[0]}</span>}</td>
                  <td>
                    <div className="ov-mini co-bar"><div style={{ width: `${Math.round(p.health.progress * 100)}%`, background: HEALTH[p.health.status].color }} /></div>
                    <span className="muted small">{p.health.done} of {p.health.total} tasks done</span>
                  </td>
                  <td className="right">
                    {p.mine.open ? <Link className="count-btn" href={`/boards/${p.id}?only=open&mine=1`} aria-label={`Open tasks in ${p.name}`}>{p.mine.open} open</Link> : <span className="muted">—</span>}
                    {p.mine.overdue > 0 && <Link className="count-btn overdue" href={`/boards/${p.id}?only=overdue&mine=1`}>{p.mine.overdue} overdue</Link>}
                  </td>
                  <td>{p.health.nextDate ? <><strong>{shortDate(p.health.nextDate)}</strong><span className="muted small">{p.health.nextLabel}</span></> : <span className="muted">—</span>}</td>
                </tr>
              ))}
              {list.length === 0 && <tr><td colSpan={5} className="muted">Nothing here. <button className="link-btn" onClick={() => setShow('all')}>Show all my projects</button></td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
