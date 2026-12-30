'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Scorecard } from '@/lib/scorecards';
import { api } from '../api';
import { hasFeature, SHOW_GOALS } from '@/lib/features';
import { MEASURE_SOURCES } from '@/lib/types';
import type { Measure, MeasureFrequency, MeasureSource, Overview } from '@/lib/types';
import { HEALTH, itemState, projectHealth } from '@/lib/health';
import { canManageProject } from '@/lib/permissions';
import { Avatar, InlineText } from '../cells';
import { Icon } from '../Icon';
import { Modal } from '../Popover';
import { useApp } from '../Shell';
import { fmtNumber, relTime, shortDate } from '../util';
import type { BoardApi } from './useBoard';
import { LocationPicker } from './RolloutView';
import type { Focus } from '@/lib/focus';

const FREQ: { id: MeasureFrequency; label: string }[] = [
  { id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' }, { id: 'quarterly', label: 'Quarterly' },
];

export function HealthPill({ status }: { status: keyof typeof HEALTH }) {
  const h = HEALTH[status];
  return <span className="pill health-pill" style={{ background: h.color, color: '#fff' }}>{h.label}</span>;
}

/** The project's details, health and success measures, above its task list. */
export function ProjectOverview({ b, readOnly, onFocus, onDelete }: { b: BoardApi; readOnly: boolean; onFocus: (f: Focus) => void; onDelete: () => void }) {
  const { users, userById, goals, departments, user, locations, reload } = useApp();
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

  const person = (key: 'owner_id', label: string) => (
    <label>{label}
      <select value={ov[key] ?? ''} disabled={readOnly || (!!ov.owner_id && !canManageProject(user, ov.owner_id))} title={ov.owner_id && !canManageProject(user, ov.owner_id) ? 'Only the project owner or an admin can hand the project on' : undefined} onChange={(e) => save({ [key]: e.target.value ? Number(e.target.value) : null })}>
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
          {h.reasons.length > 0 && <ul className="ov-reasons">{h.reasons.map((r) => <li key={r}>{reasonFocus(r) ? <button className="link-btn" onClick={() => onFocus(reasonFocus(r)!)}>{r}</button> : r}</li>)}</ul>}
          <div className="ov-progress" aria-label={`${h.done} of ${h.total} tasks done`}>
            <div style={{ width: `${Math.round(h.progress * 100)}%`, background: HEALTH[h.status].color }} />
          </div>
          <span className="muted small"><button className="link-btn small" onClick={() => onFocus('done')}>{h.done} of {h.total} tasks done</button>
            {' · '}<button className="link-btn small" onClick={() => onFocus('open')}>{h.total - h.done} open</button></span>
        </div>
        <Stat label="Overdue" value={h.overdue} warn={h.overdue > 0} onClick={() => onFocus('overdue')} />
        <Stat label="Stuck" value={h.blocked} warn={h.blocked > 0} onClick={() => onFocus('stuck')} />
        <Stat label="Hours planned" value={fmtNumber(h.estimate, 'h')} onClick={() => onFocus('hours')} />
        <Stat label="Hours used" value={fmtNumber(h.actual, 'h')} warn={h.estimate > 0 && h.actual > h.estimate} onClick={() => onFocus('hours')} />
        <Stat label={h.nextLabel} value={h.nextDate ? shortDate(h.nextDate) : '—'} onClick={() => onFocus('upcoming')} />
      </section>

      {ov.locations.length > 0 && hasFeature(user, 'scorecards', 'report') && <ComplianceStrip boardId={data.board.id} clinics={ov.locations.length} questions={ov.score_items.length} updatedAt={data.board.overview} />}

      <div className="ov-grid">
        <section className="ov-card">
          <h3><Icon name="flag" size={15} />Project details</h3>
          <fieldset className="idea-form" disabled={readOnly}>
            {SHOW_GOALS && <label className="span2">Company goal
              <ListSelect value={ov.goal} options={goals} empty="Which company goal does this serve?" onChange={(goal) => save({ goal })} />
            </label>}
            <label>Department
              <ListSelect value={ov.department} options={departments} empty="Pick the department that runs it" onChange={async (department) => { if (await save({ department })) reload(); }} />
            </label>
            {person('owner_id', 'Project owner')}
            <label>Start<input type="date" value={ov.start} onChange={(e) => save({ start: e.target.value })} /></label>
            <label>Go-live<input type="date" value={ov.go_live} onChange={(e) => save({ go_live: e.target.value })} /></label>
            <label>Compliance goal (%)
              <input type="number" min={1} max={100} defaultValue={ov.compliance_goal ?? 90} key={ov.compliance_goal ?? 90}
                onBlur={(e) => { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= 100 && n !== (ov.compliance_goal ?? 90)) save({ compliance_goal: n }); else e.target.value = String(ov.compliance_goal ?? 90); }} />
            </label>
          </fieldset>
          <ScopePicker b={b} readOnly={readOnly} all={locations} isAdmin={user.role === 'admin'} />
        </section>

        <section className="ov-card">
          <h3><Icon name="board" size={15} />Phases</h3>
          <ul className="ov-phases">
            {data.groups.map((g) => {
              const items = data.items.filter((i) => i.group_id === g.id && !i.parent_id);
              const done = items.filter((i) => itemState(data.board.columns, i).done).length;
              return (
                <li key={g.id} className="clickable" onClick={(e) => { if (!(e.target as HTMLElement).closest('.inline-text, input')) onFocus(`phase:${g.id}`); }}>
                  <span className="dot" style={{ background: g.color }} />
                  <span className="grow">{readOnly ? g.title : <InlineText value={g.title} onSave={(title) => title.trim() && b.updateGroup(g.id, { title: title.trim() })} />}</span>
                  <span className="muted small" title={`${done} of ${items.length} tasks done`}>{done}/{items.length}</span>
                  <div className="ov-mini"><div style={{ width: `${items.length ? (done / items.length) * 100 : 0}%`, background: g.color }} /></div>
                  <button className="link-btn small" onClick={(e) => { e.stopPropagation(); onFocus(`phase:${g.id}`); }} aria-label={`Open tasks in ${g.title}`}>Tasks →</button>
                </li>
              );
            })}
          </ul>
          {!readOnly && <button className="btn ghost" onClick={() => b.addGroup(false, 'New phase')}><Icon name="plus" />Add phase</button>}
          <p className="muted small">Phases are the groups of tasks on the Table. Click a name to rename it, or click the row to see its tasks.</p>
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
                  <td><strong>{m.current || '—'}</strong>{m.source && <span className="pill auto-pill" title={MEASURE_SOURCES.find((x) => x.id === m.source)?.label}>Auto</span>}</td>
                  <td>{FREQ.find((f) => f.id === m.frequency)?.label}</td>
                  <td>{m.owner_id ? <span className="row gap-s"><Avatar user={userById.get(m.owner_id)} size={20} />{userById.get(m.owner_id)?.name}</span> : '—'}</td>
                  <td className="muted">{m.updated_at ? relTime(m.updated_at) : 'Never'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {editing && <MeasureDialog m={editing} hasClinics={ov.locations.length > 0} isNew={!ov.measures.some((x) => x.id === editing.id)} onSave={saveMeasure} onRemove={removeMeasure} onClose={() => setEditing(null)} />}
      {!readOnly && canManageProject(user, ov.owner_id) && (
        <section className="ov-card ov-danger">
          <div className="row gap"><div className="grow"><h3><Icon name="trash" size={15} />Delete project</h3>
            <p className="muted small">Removes this project with all its tasks, phases and measures. It goes to the trash, where an admin can restore it for 30 days.</p></div>
            <button className="btn danger" onClick={onDelete}>Delete project</button>
          </div>
        </section>
      )}
      {user.role === 'admin' && ((SHOW_GOALS && !goals.length) || !departments.length) && (
        <p className="muted small">Tip: set the {SHOW_GOALS && 'company goals and '}departments people pick from in Admin → Dropdown lists.</p>
      )}
    </div>
  );
}

/** Who the project reaches: the whole company, whole regions, or picked clinics. */
function ScopePicker({ b, readOnly, all, isAdmin }: { b: BoardApi; readOnly: boolean; all: { name: string; region: string }[]; isAdmin: boolean }) {
  const ov = b.data!.board.overview;
  const scope = ov.scope || (ov.locations.length ? 'clinic' : '');
  const regions = [...new Set(all.map((l) => l.region || 'Other'))];
  const reach = ov.locations.length;
  const reachRegions = new Set(all.filter((l) => ov.locations.includes(l.name)).map((l) => l.region || 'Other')).size;
  // Corporate projects reach no clinics: no clinic picks and no Rollout tab.
  const pick = (next: '' | 'company' | 'region' | 'clinic') => b.saveOverview(next ? { scope: next } : { scope: '', regions: [], locations: [] });
  const SCOPES = [{ id: '', label: 'Corporate' }, { id: 'company', label: 'Company-wide' }, { id: 'region', label: 'Regions' }, { id: 'clinic', label: 'Clinics' }] as const;
  return (
    <div className="ov-scope">
      <div className="row gap"><strong className="small">Reaches</strong>
        <div className="seg" role="group" aria-label="Project scope">
          {SCOPES.map((x) => (
            <button key={x.id} className={scope === x.id ? 'on' : ''} aria-pressed={scope === x.id} disabled={readOnly} onClick={() => pick(x.id)}>{x.label}</button>
          ))}
        </div>
        <span className="muted small">{scope ? `${reach} ${reach === 1 ? 'clinic' : 'clinics'} in ${reachRegions} ${reachRegions === 1 ? 'region' : 'regions'}` : 'No clinics, so no Rollout tab'}</span>
      </div>
      {scope !== '' && all.length === 0 && <p className="muted small">{isAdmin ? <>Add your clinics and regions in <a href="/admin?tab=lists">Admin → Dropdown lists → Locations</a>.</> : 'Ask an admin to add the clinics and regions.'}</p>}
      {scope === 'company' && all.length > 0 && <p className="muted small">Every clinic, including ones added later.</p>}
      {scope === 'region' && all.length > 0 && (
        <div className="ov-scope-regions">
          {regions.map((r) => (
            <label key={r} className="row gap-s"><input type="checkbox" disabled={readOnly} checked={ov.regions.includes(r)}
              onChange={(e) => b.saveOverview({ scope: 'region', regions: e.target.checked ? [...ov.regions, r] : ov.regions.filter((x) => x !== r) })} />
              {r} <span className="muted small">({all.filter((l) => (l.region || 'Other') === r).length})</span></label>
          ))}
          <p className="muted small">Clinics added to these regions later are included automatically.</p>
        </div>
      )}
      {scope === 'clinic' && all.length > 0 && !readOnly && <LocationPicker b={b} compact />}
    </div>
  );
}

/** A dropdown from an admin-managed list. A saved value that is no longer on the list stays selectable. */
function ListSelect({ value, options, empty, onChange }: { value: string; options: string[]; empty: string; onChange: (v: string) => void }) {
  const list = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {list.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

/** Every number on the Overview opens the tasks behind it. */
function Stat({ label, value, warn, onClick }: { label: string; value: string | number; warn?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`ov-stat ${warn ? 'warn' : ''}`} onClick={onClick} title={`Show the tasks behind ${label.toLowerCase()}`}>
      <strong>{value}</strong><span>{label}</span>
    </button>
  );
}

function reasonFocus(r: string): Focus | null {
  if (/overdue/.test(r)) return 'overdue';
  if (/stuck/.test(r)) return 'stuck';
  if (/Go-live in/.test(r)) return 'open';
  return null;
}

function blankMeasure(): Measure {
  return { id: `m_${Math.random().toString(36).slice(2, 9)}`, name: '', target: '', baseline: '', current: '', frequency: 'monthly', owner_id: null, updated_at: null };
}

function MeasureDialog({ m, hasClinics, isNew, onSave, onRemove, onClose }: {
  m: Measure; hasClinics: boolean; isNew: boolean; onSave: (m: Measure) => void; onRemove: (id: string) => void; onClose: () => void;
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
          <label className="span2">Where the number comes from
            <select value={f.source ?? ''} onChange={(e) => set({ source: e.target.value as MeasureSource })}>
              {MEASURE_SOURCES.filter((x) => !x.clinics || hasClinics || f.source === x.id).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </label>
          <label>Where it is now
            <input value={f.source ? (f.source === m.source ? f.current : '') : f.current} disabled={!!f.source} placeholder={f.source ? 'Filled in when you save' : ''} onChange={(e) => set({ current: e.target.value })} />
            {f.source && <span className="muted small">Filled in automatically</span>}
          </label>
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
          <button className="btn primary">{isNew || f.source ? 'Save measure' : 'Save reading'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** This month's compliance score for a project run in clinics: the average of each clinic's yes answers. */
function ComplianceStrip({ boardId, clinics, questions, updatedAt }: { boardId: number; clinics: number; questions: number; updatedAt: unknown }) {
  const [card, setCard] = useState<Scorecard | null>(null);
  useEffect(() => { api<Scorecard>(`/scorecards/${boardId}`).then(setCard).catch(() => setCard(null)); }, [boardId, updatedAt]);
  if (!card) return null;
  const scored = card.regions.flatMap((r) => r.locations).filter((l) => l.score !== null).length;
  const band = card.overall === null ? '' : card.overall >= card.goal ? 'band-goal' : card.overall >= card.coach ? 'band-coach' : 'band-low';
  return (
    <section className="ov-card ov-compliance" aria-label="Compliance this month">
      <strong>Compliance this month</strong>
      {card.overall === null ? <span className="muted">Not scored yet</span> : <span className={`pill ${band}`}>{card.overall}%</span>}
      <span className="muted small">Goal {card.goal}% · {scored} of {clinics} clinics scored · {questions} {questions === 1 ? 'question' : 'questions'}</span>
      <Link className="btn push" href={`/scorecards?project=${boardId}`}>Enter scores</Link>
    </section>
  );
}
