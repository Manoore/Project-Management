'use client';
import { askText } from '../dialogs';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { DashboardCard } from '@/lib/types';
import { api, attempt, toast } from '../api';
import { Icon } from '../Icon';
import { useApp } from '../Shell';
import { relTime } from '../util';
import { DashboardView } from './DashboardView';

/**
 * Dashboards: a card for each one, saying what it covers and how that work stands,
 * and the picked dashboard open underneath.
 */
export function DashboardIndex({ selected }: { selected?: number }) {
  const { workspaces, reload, user } = useApp();
  const router = useRouter();
  const [cards, setCards] = useState<DashboardCard[] | null>(null);
  const [search, setSearch] = useState('');
  const [ws, setWs] = useState('');

  const load = useCallback(() => api<DashboardCard[]>('/dashboards').then(setCards).catch((e) => toast(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    const target = workspaces.find((w) => String(w.id) === ws) ?? workspaces[0];
    if (!target) return;
    const name = await askText({ title: 'New dashboard', label: 'Dashboard name', value: 'New dashboard', action: 'Create' });
    if (!name?.trim()) return;
    const r = await attempt(api<{ id: number }>('/dashboards', 'POST', { workspace_id: target.id, name }));
    await Promise.all([reload(), load()]);
    if (r) router.push(`/dashboards/${r.id}`);
  };

  if (!cards) return <div className="center-screen"><div className="spinner" /></div>;
  const wsOptions = [...new Map(cards.map((c) => [c.workspace_id, c.workspace])).entries()];
  const s = search.trim().toLowerCase();
  const shown = cards.filter((c) => (!ws || String(c.workspace_id) === ws)
    && (!s || c.name.toLowerCase().includes(s) || c.boards.some((b) => b.name.toLowerCase().includes(s))));
  const current = cards.find((c) => c.id === selected) ?? (selected ? undefined : shown[0]);

  return (
    <div className="dash-hub">
      <div className="page-pad dash-hub-head">
        <div className="row between">
          <h1>Dashboards</h1>
          {user.role !== 'viewer' && <button className="btn primary" onClick={create}><Icon name="plus" />New dashboard</button>}
        </div>
        <p className="muted">Pick a dashboard to open it. Each card shows what it covers and how that work stands today.</p>
        {cards.length > 0 && (
          <div className="row gap dash-tools">
            <div className="search"><Icon name="search" size={15} /><input placeholder="Find a dashboard or board" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Find a dashboard" /></div>
            {wsOptions.length > 1 && (
              <label className={`filter-pick ${ws ? 'on' : ''}`}><span>Department</span>
                <select aria-label="Department" value={ws} onChange={(e) => setWs(e.target.value)}>
                  <option value="">All departments</option>{wsOptions.map(([wid, n]) => <option key={wid} value={wid}>{n}</option>)}
                </select>
              </label>
            )}
            <span className="muted small push">{shown.length} of {cards.length} {cards.length === 1 ? 'dashboard' : 'dashboards'}</span>
          </div>
        )}
      </div>

      {!cards.length ? (
        <div className="page-pad"><div className="empty-view"><p>No dashboards yet. A dashboard sums up one or more boards with numbers, charts and lists.</p></div></div>
      ) : (
        <div className="dash-picker" role="listbox" aria-label="Dashboards">
          {shown.map((c) => {
            const pct = c.items ? Math.round((c.done / c.items) * 100) : 0;
            const on = c.id === current?.id;
            return (
              <button key={c.id} role="option" aria-selected={on} className={`dash-card ${on ? 'on' : ''}`}
                onClick={() => router.push(`/dashboards/${c.id}`)}>
                <span className="dash-card-ws"><i style={{ background: c.workspace_color }} />{c.workspace}{on && <b className="dash-card-open">Open</b>}</span>
                <strong className="dash-card-name">{c.name}</strong>
                <span className="muted small dash-card-boards">
                  {c.boards.length === 0 ? 'No boards picked yet' : `Covers ${c.boards.slice(0, 2).map((b) => b.name).join(', ')}${c.boards.length > 2 ? ` and ${c.boards.length - 2} more` : ''}`}
                </span>
                <span className="dash-card-stats">
                  <span><b>{c.items}</b>items</span>
                  <span><b>{pct}%</b>done</span>
                  <span className={c.overdue ? 'bad' : ''}><b>{c.overdue}</b>overdue</span>
                  <span className={c.stuck ? 'bad' : ''}><b>{c.stuck}</b>stuck</span>
                </span>
                <span className="ov-mini dash-card-bar"><span style={{ width: `${pct}%` }} /></span>
                <span className="muted small dash-card-foot">
                  {c.widgets.length} {c.widgets.length === 1 ? 'widget' : 'widgets'} · {c.people} {c.people === 1 ? 'person' : 'people'}{c.updated_at ? ` · updated ${relTime(c.updated_at)}` : ''}
                </span>
              </button>
            );
          })}
          {!shown.length && <p className="muted">No dashboards match.</p>}
        </div>
      )}

      {current ? <DashboardView key={current.id} id={current.id} embedded onChanged={load} />
        : selected && cards.length > 0 ? <div className="page-pad"><p className="muted">That dashboard no longer exists. Pick another above.</p></div> : null}
    </div>
  );
}
