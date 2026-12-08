'use client';
import { useEffect, useState } from 'react';
import type { Measure, MeasureFrequency, Overview } from '@/lib/types';
import { HEALTH, itemState, projectHealth } from '@/lib/health';
import { Avatar } from '../cells';
import { Icon } from '../Icon';
import { Modal } from '../Popover';
import { useApp } from '../Shell';
import { fmtNumber, relTime, shortDate } from '../util';
import type { BoardApi } from './useBoard';

const FREQ: { id: MeasureFrequency; label: string }[] = [
  { id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' }, { id: 'quarterly', label: 'Quarterly' },
];

export function HealthPill({ status }: { status: keyof typeof HEALTH }) {
  const h = HEALTH[status];
  return <span className="pill health-pill" style={{ background: h.color, color: '#fff' }}>{h.label}</span>;
}

/** The project's details, health and success measures, above its task list. */
export function ProjectOverview({ b, readOnly }: { b: BoardApi; readOnly: boolean }) {
  const { users, userById, goals, departments } = useApp();
  const [editing, setEditing] = useState<Measure | null>(null);
  const data = b.data!;
  const ov = data.board.overview;
  const h = projectHealth(data.board, data.items);
  const save = (patch: Partial<Overview>) => b.saveOverview(patch);

  const saveMeasure = (m: Measure) => {
    const exists = ov.measures.some((x) => x.id === m.id);
    save({ measures: exists ? ov.measures.map((x) => (x.id === m.id ? m : x)) : [...ov.measures, m] });
    setEditing(null);
  };
  const removeMeasure = (id: string) => { save({ measures: ov.measures.filter((x) => x.id !== id) }); setEditing(null); };

  const person = (key: 'owner_id' | 'sponsor_id', label: string) => (
    <label>{label}
      <select value={ov[key] ?? ''} disabled={readOnly} onChange={(e) => save({ [key]: e.target.value ? Number(e.target.value) : null })}>
        <option value="">Not set</option>
        {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
    </label>
  );

  return (
    <div className="overview">
      <section className="ov-health">
        <div className="ov-health-main">
          <div className="row gap"><HealthPill status={h.status} /><span className="muted small">Worked out from the tasks</span></div>
          {h.reasons.length > 0 && <ul className="ov-reasons">{h.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
          <div className="ov-progress" aria-label={`${h.done} of ${h.total} tasks done`}>
            <div style={{ width: `${Math.round(h.progress * 100)}%`, background: HEALTH[h.status].color }} />
          </div>
          <span className="muted small">{h.done} of {h.total} tasks done</span>
        </div>
        <Stat label="Overdue" value={h.overdue} warn={h.overdue > 0} />
        <Stat label="Stuck" value={h.blocked} warn={h.blocked > 0} />
        <Stat label="Hours planned" value={fmtNumber(h.estimate, 'h')} />
        <Stat label="Hours used" value={fmtNumber(h.actual, 'h')} warn={h.estimate > 0 && h.actual > h.estimate} />
        <Stat label={h.nextLabel} value={h.nextDate ? shortDate(h.nextDate) : '—'} />
      </section>

      <div className="ov-grid">
        <section className="ov-card">
          <h3><Icon name="flag" size={15} />Project details</h3>
          <fieldset className="idea-form" disabled={readOnly}>
            <label className="span2">Company goal
              <BlurInput list="ov-goals" value={ov.goal} placeholder="Which company goal does this serve?" onSave={(goal) => save({ goal })} />
              <datalist id="ov-goals">{goals.map((g) => <option key={g} value={g} />)}</datalist>
            </label>
            <label>Department
              <BlurInput list="ov-depts" value={ov.department} placeholder="Team that runs it" onSave={(department) => save({ department })} />
              <datalist id="ov-depts">{departments.map((d) => <option key={d} value={d} />)}</datalist>
            </label>
            {person('owner_id', 'Project owner')}
            {person('sponsor_id', 'Sponsor')}
            <span />
            <label>Start<input type="date" value={ov.start} onChange={(e) => save({ start: e.target.value })} /></label>
            <label>Go-live<input type="date" value={ov.go_live} onChange={(e) => save({ go_live: e.target.value })} /></label>
          </fieldset>
        </section>

        <section className="ov-card">
          <h3><Icon name="board" size={15} />Phases</h3>
          <ul className="ov-phases">
            {data.groups.map((g) => {
              const items = data.items.filter((i) => i.group_id === g.id);
              const done = items.filter((i) => itemState(data.board.columns, i).done).length;
              return (
                <li key={g.id}>
                  <span className="dot" style={{ background: g.color }} />
                  <span className="grow">{g.title}</span>
                  <span className="muted small">{done}/{items.length}</span>
                  <div className="ov-mini"><div style={{ width: `${items.length ? (done / items.length) * 100 : 0}%`, background: g.color }} /></div>
                </li>
              );
            })}
          </ul>
          <p className="muted small">Each group on the board is a phase.</p>
        </section>
      </div>

      <section className="ov-card">
        <div className="row"><h3 className="grow"><Icon name="target" size={15} />Success measures</h3>
          {!readOnly && <button className="btn" onClick={() => setEditing(blankMeasure())}><Icon name="plus" />Add measure</button>}
        </div>
        {ov.measures.length === 0 ? (
          <p className="ov-warn">Add at least one success measure before the project starts, so everyone knows what done looks like.</p>
        ) : (
          <table className="admin-table">
            <thead><tr><th>Measure</th><th>Goal</th><th>Started at</th><th>Now</th><th>How often</th><th>Who updates it</th><th>Last update</th></tr></thead>
            <tbody>
              {ov.measures.map((m) => (
                <tr key={m.id} className={readOnly ? '' : 'clickable'} onClick={() => !readOnly && setEditing(m)}>
                  <td><strong>{m.name}</strong></td><td>{m.target || '—'}</td><td>{m.baseline || '—'}</td>
                  <td><strong>{m.current || '—'}</strong></td>
                  <td>{FREQ.find((f) => f.id === m.frequency)?.label}</td>
                  <td>{m.owner_id ? <span className="row gap-s"><Avatar user={userById.get(m.owner_id)} size={20} />{userById.get(m.owner_id)?.name}</span> : '—'}</td>
                  <td className="muted">{m.updated_at ? relTime(m.updated_at) : 'Never'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {editing && <MeasureDialog m={editing} isNew={!ov.measures.some((x) => x.id === editing.id)} onSave={saveMeasure} onRemove={removeMeasure} onClose={() => setEditing(null)} />}
    </div>
  );
}

function BlurInput({ value, onSave, ...rest }: { value: string; onSave: (v: string) => void; list: string; placeholder: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input {...rest} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onSave(v.trim()); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}

function Stat({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) {
  return <div className={`ov-stat ${warn ? 'warn' : ''}`}><strong>{value}</strong><span>{label}</span></div>;
}

function blankMeasure(): Measure {
  return { id: `m_${Math.random().toString(36).slice(2, 9)}`, name: '', target: '', baseline: '', current: '', frequency: 'monthly', owner_id: null, updated_at: null };
}

function MeasureDialog({ m, isNew, onSave, onRemove, onClose }: {
  m: Measure; isNew: boolean; onSave: (m: Measure) => void; onRemove: (id: string) => void; onClose: () => void;
}) {
  const { users } = useApp();
  const [f, setF] = useState(m);
  const set = (patch: Partial<Measure>) => setF({ ...f, ...patch });
  const submit = () => {
    if (!f.name.trim()) return;
    // Saving a reading counts as updating it, even when the number hasn't changed.
    onSave({ ...f, updated_at: new Date().toISOString() });
  };
  return (
    <Modal title={isNew ? 'Add success measure' : 'Success measure'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <fieldset className="idea-form">
          <label className="span2">What you will measure<input autoFocus required value={f.name} placeholder="e.g. Clinics meeting the standard" onChange={(e) => set({ name: e.target.value })} /></label>
          <label>Goal<input value={f.target} placeholder="e.g. 90%" onChange={(e) => set({ target: e.target.value })} /></label>
          <label>Where it started<input value={f.baseline} placeholder="e.g. 62%" onChange={(e) => set({ baseline: e.target.value })} /></label>
          <label>Where it is now<input value={f.current} onChange={(e) => set({ current: e.target.value })} /></label>
          <label>How often it is updated
            <select value={f.frequency} onChange={(e) => set({ frequency: e.target.value as MeasureFrequency })}>{FREQ.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
          </label>
          <label className="span2">Who updates it
            <select value={f.owner_id ?? ''} onChange={(e) => set({ owner_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Not set</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        </fieldset>
        <div className="row gap idea-actions">
          {!isNew && <button type="button" className="btn danger" onClick={() => onRemove(m.id)}>Remove</button>}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">{isNew ? 'Save measure' : 'Save reading'}</button>
        </div>
      </form>
    </Modal>
  );
}
