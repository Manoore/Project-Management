'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { CompanyRules, Handoff } from '@/lib/types';
import { api, attempt, toast } from './api';
import { FilterBar, useFilters } from './Filters';
import { Icon } from './Icon';
import { useApp } from './Shell';
import { relTime, shortDate, todayStr } from './util';

type Data = { open: Handoff[]; recent: Handoff[]; rules: CompanyRules };

/** Work passed between teams, and the company-wide rules that keep it moving. */
export function HandoffsView() {
  const { userById, user, handoffAccess } = useApp();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [places, setPlaces] = useFilters();
  const load = useCallback(() => api<Data>('/handoffs').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error) return <div className="page-pad"><h1>Handoffs</h1><p className="muted">{error}.</p></div>;
  if (!data) return <div className="center-screen"><div className="spinner" /></div>;

  const today = todayStr();
  const name = (id: number | null) => (id ? userById.get(id)?.name ?? 'Former member' : '');
  const days = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86400000));
  // The Team filter keeps handoffs that team sends or receives.
  const team = places.department;
  const mine = (h: Handoff) => !team || h.from_team === team || h.to_team === team;
  const openList = data.open.filter(mine);
  const recent = data.recent.filter(mine);
  const stuck = openList.filter((h) => days(h.created_at) > data.rules.stuckDays);
  const answer = async (h: Handoff, a: 'confirm' | 'not_right') => {
    if (await attempt(api(`/handoffs/${h.id}`, 'POST', { answer: a }))) { toast(a === 'confirm' ? 'Confirmed' : 'Sent back'); load(); }
  };
  const saveRules = async (patch: Partial<CompanyRules>) => {
    const s = await attempt(api<{ rules: CompanyRules }>('/admin/settings', 'PATCH', { rules: { ...data.rules, ...patch } }));
    if (s) setData({ ...data, rules: s.rules });
  };

  return (
    <div className="page-pad handoffs">
      <h1>Handoffs and rules</h1>
      <p className="muted">When one department finishes its part, the next department gets a task to confirm it. Nothing depends on someone remembering to ask in a meeting.</p>
      <p className="muted small">{handoffAccess.visibility === 'everyone' ? 'Everyone can see these handoffs.' : handoffAccess.visibility === 'admins' ? 'Only admins can see this page.' : user.role === 'admin' ? 'You see every handoff. Others see only the ones their team sends or receives.' : 'You see the handoffs you or your team send or receive.'}
        {user.role === 'admin' && <> <Link href="/admin?tab=handoffs">Change who sees them and which departments hand work to which</Link></>}</p>

      <ol className="ho-flow">
        <li><strong>A department finishes a task</strong><span>marked “Needs confirmation” on the task’s Details tab</span></li>
        <li><strong>The next department gets a task</strong><span>created automatically, due in {data.rules.confirmDays} days</span></li>
        <li><strong>They confirm, or say it’s not right</strong><span>not right sends it back as stuck, with their note</span></li>
        <li><strong>Waiting too long?</strong><span>after {data.rules.stuckDays} days it shows as stuck and both sides are told</span></li>
      </ol>

      <section className="co-goal">
        <header><h2>Open handoffs</h2><span className="muted small">{openList.length} open{team ? ` for ${team}` : ''}{stuck.length ? ` · ${stuck.length} stuck longer than ${data.rules.stuckDays} days` : ''}</span></header>
        <FilterBar show={['department']} filters={places} onChange={setPlaces} onClear={() => setPlaces({ department: '' })}
          extraDepartments={[...data.open, ...data.recent].flatMap((h) => [h.from_team, h.to_team]).filter(Boolean)} />
        {openList.length === 0 ? <p className="muted">{team ? `Nothing is waiting between ${team} and another department.` : 'Nothing is waiting on another department.'}</p> : (
          <table className="admin-table co-table">
            <thead><tr><th>From</th><th>To</th><th>What is waiting</th><th>Project</th><th>Waiting</th><th>Status</th><th /></tr></thead>
            <tbody>
              {openList.map((h) => {
                const isStuck = days(h.created_at) > data.rules.stuckDays;
                const late = h.due && h.due < today;
                return (
                  <tr key={h.id}>
                    <td><strong>{h.from_team || '—'}</strong><span className="muted small">{name(h.from_user)}</span></td>
                    <td><strong>{h.to_team || '—'}</strong><span className="muted small">{name(h.to_user)}</span></td>
                    <td><Link className="co-name" href={`/boards/${h.board_id}?item=${h.confirm_item_id ?? h.item_id}`}>{h.ask}</Link><span className="muted small">After “{h.item_name}”</span></td>
                    <td>{h.board_name}</td>
                    <td>{days(h.created_at)} {days(h.created_at) === 1 ? 'day' : 'days'}{h.due && <span className={`small ${late ? 'overdue' : 'muted'}`}>Due {shortDate(h.due)}</span>}</td>
                    <td><span className="pill tiny" style={{ background: isStuck ? '#e0505b' : late ? '#f2a93b' : '#1f9d6b', color: '#fff' }}>{isStuck ? 'Stuck' : late ? 'Late' : 'On time'}</span></td>
                    <td className="right">
                      {(h.to_user === user.id || user.role === 'admin') && (
                        <span className="row gap-s">
                          <button className="btn ghost" onClick={() => answer(h, 'not_right')}>Not right</button>
                          <button className="btn" onClick={() => answer(h, 'confirm')} aria-label={`Confirm ${h.ask}`}><Icon name="check" size={14} />Confirm</button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="co-goal">
        <header><h2>Rules that run by themselves</h2><span className="muted small">{user.role === 'admin' ? 'Turn each rule on or off and pick the days.' : 'Only admins can change these.'}</span></header>
        <div className="rule-grid">
          <Rule on={data.rules.handoffTasks} admin={user.role === 'admin'} onToggle={(v) => saveRules({ handoffTasks: v })}>
            When a task marked <b>needs confirmation</b> is done, create a task for the receiving person to confirm it, due in{' '}
            <DaysPick value={data.rules.confirmDays} admin={user.role === 'admin'} onChange={(n) => saveRules({ confirmDays: n })} label="Default confirmation days" /> days.
          </Rule>
          <Rule on={data.rules.stuckAlerts} admin={user.role === 'admin'} onToggle={(v) => saveRules({ stuckAlerts: v })}>
            When a confirmation is open more than{' '}
            <DaysPick value={data.rules.stuckDays} admin={user.role === 'admin'} onChange={(n) => saveRules({ stuckDays: n })} label="Days before a handoff is stuck" /> days,
            mark it <b>stuck</b> and tell both people and the project owner.
          </Rule>
          <Rule on={data.rules.overdueAlerts} admin={user.role === 'admin'} onToggle={(v) => saveRules({ overdueAlerts: v })}>
            When a task is{' '}
            <DaysPick value={data.rules.overdueDays} admin={user.role === 'admin'} onChange={(n) => saveRules({ overdueDays: n })} label="Days overdue before telling the owner" /> days
            overdue, tell the people on it and the <b>project owner</b>.
          </Rule>
        </div>
        <p className="muted small">Project-level rules, such as “when status changes to Done, move to Completed”, live under Automate on each project and are listed in Admin.</p>
      </section>

      {recent.length > 0 && (
        <section className="co-goal">
          <header><h2>Answered in the last 30 days</h2></header>
          <ul className="co-attention">
            {recent.map((h) => (
              <li key={h.id}>
                <span className="co-kind" style={{ color: h.status === 'confirmed' ? '#1f9d6b' : '#c8333f' }}>{h.status === 'confirmed' ? 'Confirmed' : 'Not right'}</span>
                <Link href={`/boards/${h.board_id}?item=${h.item_id}`}>{h.ask}</Link>
                <span className="muted small">{h.board_name} · {name(h.to_user)} · {h.resolved_at ? relTime(h.resolved_at) : ''}{h.response ? ` · “${h.response}”` : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Rule({ on, admin, onToggle, children }: { on: boolean; admin: boolean; onToggle: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <div className={`rule-card ${on ? '' : 'off'}`}>
      <label className="row gap-s rule-toggle">
        <input type="checkbox" checked={on} disabled={!admin} onChange={(e) => onToggle(e.target.checked)} />{on ? 'On' : 'Off'}
      </label>
      <p>{children}</p>
    </div>
  );
}

function DaysPick({ value, admin, onChange, label }: { value: number; admin: boolean; onChange: (n: number) => void; label: string }) {
  if (!admin) return <b>{value}</b>;
  return (
    <select className="days-pick" aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {[1, 2, 3, 5, 7, 10, 14, 21, 30].map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );
}
