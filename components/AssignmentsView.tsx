'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { NO_STATUS, NO_TEAM, UNASSIGNED, type AssignedTask } from '@/lib/assignments';
import { api } from './api';
import { Avatar } from './cells';
import { Modal } from './Popover';
import { useApp } from './Shell';
import { TeamsHeader } from './TeamsView';
import { shortDate } from './util';

type RowBy = 'team' | 'person' | 'project' | 'phase';
type ColBy = 'status' | 'phase';
const ROWS: { id: RowBy; label: string }[] = [{ id: 'team', label: 'Department' }, { id: 'person', label: 'Person' }, { id: 'project', label: 'Project' }, { id: 'phase', label: 'Phase' }];
const COLS: { id: ColBy; label: string }[] = [{ id: 'status', label: 'Status' }, { id: 'phase', label: 'Phase' }];

/** How many tasks each department and person has, split by status or phase. Every number opens its tasks. */
export function AssignmentsView() {
  const { userById, statusLabels, departments } = useApp();
  const [tasks, setTasks] = useState<AssignedTask[] | null>(null);
  const [error, setError] = useState('');
  const [rowBy, setRowBy] = useState<RowBy>('team');
  const [colBy, setColBy] = useState<ColBy>('status');
  const [project, setProject] = useState('');
  const [team, setTeam] = useState('');
  const [hideDone, setHideDone] = useState(false);
  const [drill, setDrill] = useState<{ title: string; tasks: AssignedTask[] } | null>(null);
  useEffect(() => { api<{ tasks: AssignedTask[] }>('/assignments').then((r) => setTasks(r.tasks), (e) => setError(e.message)); }, []);

  const projects = useMemo(() => [...new Map((tasks ?? []).map((t) => [t.board_id, t.board_name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [tasks]);
  const teams = useMemo(() => (departments.length ? departments : [...new Set((tasks ?? []).flatMap((t) => t.teams))].sort()), [tasks, departments]);

  const shown = useMemo(() => (tasks ?? []).filter((t) =>
    (!project || String(t.board_id) === project) && (!team || (team === UNASSIGNED ? !t.teams.length : t.teams.includes(team))) && (!hideDone || !t.done)), [tasks, project, team, hideDone]);

  const personName = (id: number) => userById.get(id)?.name ?? 'Former member';
  // A task with two people on it counts once for each of them, and once for each of their teams.
  const rowKeys = (t: AssignedTask): string[] => {
    if (rowBy === 'team') return t.teams.length ? t.teams : [UNASSIGNED];
    if (rowBy === 'person') return t.people.length ? t.people.map(String) : [UNASSIGNED];
    if (rowBy === 'project') return [String(t.board_id)];
    return [t.phase || 'No phase'];
  };
  const colKey = (t: AssignedTask) => (colBy === 'status' ? t.status : t.phase || 'No phase');

  const { rows, cols, colors } = useMemo(() => {
    const rowMap = new Map<string, AssignedTask[]>();
    const colOrder: string[] = [];
    const colors = new Map<string, string>();
    for (const t of shown) {
      for (const k of rowKeys(t)) rowMap.set(k, [...(rowMap.get(k) ?? []), t]);
      const c = colKey(t);
      if (!colOrder.includes(c)) colOrder.push(c);
      if (colBy === 'status') colors.set(c, t.status_color);
    }
    // Statuses follow the company's status list; phases keep the order they first appear in.
    const rank = (c: string) => { const i = statusLabels.findIndex((l) => l.label === c); return c === NO_STATUS ? 999 : i < 0 ? 500 : i; };
    const cols = colBy === 'status' ? [...colOrder].sort((a, b) => rank(a) - rank(b)) : colOrder;
    const rows = [...rowMap.entries()].sort((a, b) => (a[0] === UNASSIGNED ? 1 : b[0] === UNASSIGNED ? -1 : b[1].length - a[1].length));
    return { rows, cols, colors };
  }, [shown, rowBy, colBy, statusLabels]);

  if (error) return <div className="page-pad"><p className="form-error">{error}</p></div>;
  if (!tasks) return <div className="center-screen"><div className="spinner" /></div>;

  const projectName = new Map(projects);
  const rowLabel = (k: string) => (rowBy === 'person' && k !== UNASSIGNED ? personName(Number(k)) : rowBy === 'project' ? projectName.get(Number(k)) ?? k : k);
  const open = (title: string, list: AssignedTask[]) => list.length && setDrill({ title, tasks: list });
  const unassigned = shown.filter((t) => !t.people.length && !t.done);
  const overdue = shown.filter((t) => t.overdue);
  const openTasks = shown.filter((t) => !t.done);

  return (
    <div className="page-pad teams assign">
      <TeamsHeader view="tasks" />
      <p className="muted">How many tasks each department and person has, by status or phase. Click any number to see the tasks behind it.</p>

      <div className="co-stats assign-stats">
        <button className="co-stat" onClick={() => open('All tasks', shown)}><strong>{shown.length}</strong><span className="co-stat-label">Tasks</span><span className="muted small">{projects.length} projects</span></button>
        <button className="co-stat" onClick={() => open('Open tasks', openTasks)}><strong>{openTasks.length}</strong><span className="co-stat-label">Open</span><span className="muted small">Not done yet</span></button>
        <button className="co-stat" onClick={() => open('Overdue tasks', overdue)}><strong className={overdue.length ? 'overdue' : ''}>{overdue.length}</strong><span className="co-stat-label">Overdue</span><span className="muted small">Open past the due date</span></button>
        <button className="co-stat" onClick={() => open('Open tasks nobody is assigned to', unassigned)}><strong className={unassigned.length ? 'overdue' : ''}>{unassigned.length}</strong><span className="co-stat-label">Unassigned</span><span className="muted small">Open, with nobody on them</span></button>
      </div>

      <div className="assign-controls row gap">
        <span className="small"><strong>Rows</strong></span>
        <div className="seg" role="group" aria-label="Rows">{ROWS.map((r) => <button key={r.id} className={rowBy === r.id ? 'on' : ''} aria-pressed={rowBy === r.id} onClick={() => setRowBy(r.id)}>{r.label}</button>)}</div>
        <span className="small"><strong>Split by</strong></span>
        <div className="seg" role="group" aria-label="Split by">{COLS.map((c) => <button key={c.id} className={colBy === c.id ? 'on' : ''} aria-pressed={colBy === c.id} onClick={() => setColBy(c.id)}>{c.label}</button>)}</div>
        <select aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">All projects</option>{projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select aria-label="Department" value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="">All departments</option>{teams.map((t) => <option key={t} value={t}>{t}</option>)}<option value={UNASSIGNED}>{UNASSIGNED}</option>
        </select>
        <label className="row gap-s small"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />Hide done</label>
      </div>

      <section className="co-goal">
        {rows.length === 0 ? <p className="muted">No tasks match.</p> : (
          <div className="assign-scroll">
            <table className="admin-table co-table assign-table">
              <thead><tr>
                <th>{ROWS.find((r) => r.id === rowBy)!.label}</th>
                {cols.map((c) => <th key={c} className="center">{colBy === 'status' && <i className="dot" style={{ background: colors.get(c) }} />}{c}</th>)}
                <th className="center">Total</th><th className="center">Overdue</th>
              </tr></thead>
              <tbody>
                {rows.map(([k, list]) => {
                  const label = rowLabel(k);
                  const late = list.filter((t) => t.overdue);
                  return (
                    <tr key={k}>
                      <td>{rowBy === 'person' && k !== UNASSIGNED
                        ? <span className="row gap"><Avatar user={userById.get(Number(k))} size={24} /><span><strong>{label}</strong><br /><span className="muted small">{userById.get(Number(k))?.department || NO_TEAM}</span></span></span>
                        : <strong className={k === UNASSIGNED ? 'muted' : ''}>{label}</strong>}</td>
                      {cols.map((c) => {
                        const cell = list.filter((t) => colKey(t) === c);
                        return <td key={c} className="center">{cell.length ? <button className="count-btn" onClick={() => open(`${label}: ${c}`, cell)} aria-label={`${label}, ${c}: ${cell.length}`}>{cell.length}</button> : <span className="muted">·</span>}</td>;
                      })}
                      <td className="center"><button className="count-btn strong" onClick={() => open(label, list)} aria-label={`${label}, total: ${list.length}`}>{list.length}</button></td>
                      <td className="center">{late.length ? <button className="count-btn overdue" onClick={() => open(`${label}: overdue`, late)} aria-label={`${label}, overdue: ${late.length}`}>{late.length}</button> : <span className="muted">·</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {(rowBy === 'team' || rowBy === 'person') && <p className="muted small">A task with more than one person counts once for each of them. A person&apos;s department is set under Who has room.</p>}
      </section>

      {drill && (
        <Modal title={`${drill.title} (${drill.tasks.length})`} onClose={() => setDrill(null)} wide>
          <table className="admin-table">
            <thead><tr><th>Task</th><th>Project</th><th>Phase</th><th>Status</th><th>Assigned</th><th>Due</th></tr></thead>
            <tbody>
              {drill.tasks.map((t) => (
                <tr key={t.id}>
                  <td><Link href={`/boards/${t.board_id}?item=${t.id}`}>{t.name}</Link></td>
                  <td>{t.board_name}</td><td>{t.phase}</td>
                  <td><span className="pill" style={{ background: t.status_color, color: '#fff' }}>{t.status}</span></td>
                  <td>{t.people.length ? t.people.map(personName).join(', ') : <span className="muted">Nobody</span>}</td>
                  <td className={t.overdue ? 'overdue' : ''}>{t.due ? shortDate(t.due) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Modal>
      )}
    </div>
  );
}
