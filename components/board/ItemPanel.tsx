'use client';
import { askConfirm, askText } from '../dialogs';
import { useCallback, useEffect, useState } from 'react';
import type { Activity, HandoffPlan, Item, Repeat, Update } from '@/lib/types';
import { REPEATS } from '@/lib/types';
import { api, attempt } from '../api';
import { Icon } from '../Icon';
import { Avatar, Cell, InlineText } from '../cells';
import { handoffTargets } from '@/lib/handoff-access';
import { useApp } from '../Shell';
import { relTime } from '../util';
import type { BoardApi } from './useBoard';
import { SendToTeamDialog } from './SendToTeam';
import { itemState } from '@/lib/health';
import { WaitsOn } from './WaitsOn';
import { PlanDialog } from './PlanDialog';

export function ItemPanel({ b, itemId, onClose, initialTab, openItem }: { b: BoardApi; itemId: number; onClose: () => void; initialTab?: string | null; openItem: (id: number, tab?: string) => void }) {
  const data = b.data!;
  const item = data.items.find((i) => i.id === itemId)!;
  const parent = item.parent_id ? data.items.find((i) => i.id === item.parent_id) : undefined;
  const kids = data.items.filter((i) => i.parent_id === item.id).sort((a, z) => a.position - z.position);
  const kidsDone = kids.filter((k) => itemState(data.board.columns, k).done).length;
  const { userById, user } = useApp();
  const [sending, setSending] = useState(false);
  const [tab, setTab] = useState<'subtasks' | 'updates' | 'info' | 'activity'>(initialTab === 'info' ? 'info' : !item.parent_id && (initialTab === 'subtasks' || kids.length > 0) ? 'subtasks' : 'updates');
  const [updates, setUpdates] = useState<Update[] | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);

  const load = useCallback(async () => {
    const r = await attempt(api<{ updates: Update[]; activity: Activity[] }>(`/items/${itemId}`));
    if (r) { setUpdates(r.updates); setActivity(r.activity); }
  }, [itemId]);
  useEffect(() => { setUpdates(null); load(); }, [load]);
  // Refresh the activity log when the item changes.
  useEffect(() => { if (tab === 'activity') load(); }, [tab, item.updated_at, load]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.popover')) onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const post = async () => {
    if (!draft.trim()) return;
    setPosting(true);
    const u = await attempt(api<Update>(`/items/${itemId}/updates`, 'POST', { body: draft }));
    setPosting(false);
    if (u) {
      setUpdates((x) => [u, ...(x ?? [])]); setDraft('');
      b.replaceItem({ ...item, update_count: (item.update_count ?? 0) + 1 });
    }
  };
  const group = data.groups.find((g) => g.id === item.group_id);

  return (
    <>
      <div className="panel-backdrop" onClick={onClose} />
      <aside className="item-panel" aria-label="Item details">
        <header>
          <div className="row between">
            <span className="crumb" style={{ color: group?.color }}>{data.board.name} / {group?.title}
              {parent && <> / <button className="link-btn" onClick={() => openItem(parent.id, 'subtasks')} title="Open the parent task">Subtask of {parent.name}</button></>}
            </span>
            <button className="icon-btn" onClick={onClose} aria-label="Close panel"><Icon name="x" /></button>
          </div>
          <h2><InlineText value={item.name} onSave={(name) => b.updateItem(item.id, { name })} /></h2>
          {user.role !== 'viewer' && <button className="btn send-team" onClick={() => setSending(true)}><Icon name="handoff" />Send to another department</button>}
          <div className="tabs">
            {(['subtasks', 'updates', 'info', 'activity'] as const).filter((t) => t !== 'subtasks' || !parent).map((t) => (
              <button key={t} className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)}>
                {t === 'subtasks' ? `Subtasks${kids.length ? ` (${kidsDone}/${kids.length})` : ''}`
                  : t === 'updates' ? `Updates${updates?.length ? ` (${updates.length})` : ''}` : t === 'info' ? 'Details' : 'Activity log'}
              </button>
            ))}
          </div>
        </header>
        <div className="panel-body">
          {tab === 'subtasks' && !parent && <SubtaskRows b={b} parent={item} kids={kids} openItem={openItem} readOnly={user.role === 'viewer'} />}
          {tab === 'updates' && (
            <>
              <div className="composer">
                <textarea placeholder="Write an update. Everyone assigned to this task is notified." value={draft} onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) post(); }} rows={3} />
                <div className="row between"><span className="muted small">Ctrl + Enter to post</span><button className="btn primary" disabled={!draft.trim() || posting} onClick={post}>Update</button></div>
              </div>
              {updates === null ? <div className="spinner" /> : !updates.length ? (
                <div className="empty-note"><Icon name="chat" size={28} /><p>No updates yet. Share progress, questions or files links here.</p></div>
              ) : updates.map((u) => {
                const au = u.user_id ? userById.get(u.user_id) : undefined;
                return (
                  <article key={u.id} className="update">
                    <header><Avatar user={au} size={30} /><strong>{au?.name ?? 'Former member'}</strong><span className="muted small">{relTime(u.created_at)}</span></header>
                    <p>{u.body}</p>
                  </article>
                );
              })}
            </>
          )}
          {tab === 'info' && (
            <div className="info-grid">
              <span className="info-label">Phase</span>
              {parent ? <span className="muted">{group?.title} (same as its parent task)</span> : (
                <select value={item.group_id} onChange={(e) => b.updateItem(item.id, { group_id: Number(e.target.value) })}>
                  {data.groups.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
                </select>
              )}
              {data.board.columns.map((c) => (
                <div key={c.id} className="info-pair">
                  <span className="info-label">{c.title}</span>
                  <span className={`info-cell t-${c.type}`}>
                    <Cell col={c} value={item.values[c.id] ?? null} onChange={(v) => b.updateItem(item.id, { values: { [c.id]: v } })} />
                  </span>
                </div>
              ))}
              <span className="info-label">Repeats</span>
              <select aria-label="Repeats" value={item.repeat ?? ''} onChange={(e) => b.updateItem(item.id, { repeat: (e.target.value || null) as Repeat | null })}>
                <option value="">Does not repeat</option>
                {REPEATS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
              {(data.board.overview.scope || data.board.overview.locations.length > 0) && <ClinicTaskEditor b={b} item={item} />}
              <WaitsOn b={b} item={item} />
              <HandoffEditor b={b} itemId={item.id} />
              <span className="info-label">Created</span><span className="muted">{new Date(item.created_at).toLocaleString()}</span>
              <button className="btn danger" onClick={async () => { if (await askConfirm({ title: 'Delete task', message: kids.length ? `Delete "${item.name}" and its ${kids.length} ${kids.length === 1 ? 'subtask' : 'subtasks'}? They go to the trash, where an admin can restore them for 30 days.` : `Delete "${item.name}"? It goes to the trash, where an admin can restore it for 30 days.` })) { onClose(); b.deleteItems([item.id]); } }}><Icon name="trash" />Delete task</button>
            </div>
          )}
          {tab === 'activity' && (
            <ul className="activity">
              {activity.map((a) => {
                const au = a.user_id ? userById.get(a.user_id) : undefined;
                return <li key={a.id}><Avatar user={au} size={22} /><span>{a.text}</span><span className="muted small">{relTime(a.created_at)}</span></li>;
              })}
              {!activity.length && <p className="muted">No activity yet.</p>}
            </ul>
          )}
        </div>
      </aside>
      {sending && <SendToTeamDialog b={b} itemId={item.id} onClose={() => setSending(false)} onSent={() => { setSending(false); setTab('updates'); load(); }} />}
    </>
  );
}

/** A task's subtasks: each is a full task with its own status, owner and dates. */
function SubtaskRows({ b, parent, kids, openItem, readOnly }: { b: BoardApi; parent: Item; kids: Item[]; openItem: (id: number, tab?: string) => void; readOnly: boolean }) {
  const cols = b.data!.board.columns;
  const status = cols.find((c) => c.type === 'status');
  const person = cols.find((c) => c.type === 'person');
  const due = cols.find((c) => c.type === 'date') ?? cols.find((c) => c.type === 'timeline');
  const [v, setV] = useState('');
  const add = () => { if (v.trim()) { b.addItem(parent.group_id, v.trim(), undefined, false, parent.id); setV(''); } };
  return (
    <div className="subtask-rows">
      {!kids.length && <p className="muted">Break this task into smaller steps. Each subtask gets its own status, owner and due date, and counts in My tasks, Workload and the reports.</p>}
      {kids.map((k) => (
        <div key={k.id} className="subtask-row">
          {status && <span className={`info-cell t-status`}><Cell col={status} value={k.values[status.id] ?? null} onChange={(val) => b.updateItem(k.id, { values: { [status.id]: val } })} /></span>}
          <button className="task-name" onClick={() => openItem(k.id)} title="Open subtask">{k.name}</button>
          {person && <span className="info-cell t-person"><Cell col={person} value={k.values[person.id] ?? null} onChange={(val) => b.updateItem(k.id, { values: { [person.id]: val } })} /></span>}
          {due && <span className={`info-cell t-${due.type}`}><Cell col={due} value={k.values[due.id] ?? null} onChange={(val) => b.updateItem(k.id, { values: { [due.id]: val } })} /></span>}
        </div>
      ))}
      {!readOnly && (
        <input className="subtask-add" placeholder="+ Add subtask" value={v} onChange={(e) => setV(e.target.value)} aria-label={`Add subtask to ${parent.name}`}
          onKeyDown={(e) => { if (e.key === 'Enter') add(); }} onBlur={add} />
      )}
    </div>
  );
}

/** Marks a task as needing another team to confirm it once it is done. */
function HandoffEditor({ b, itemId }: { b: BoardApi; itemId: number }) {
  const { users, departments, user, handoffAccess } = useApp();
  const item = b.data!.items.find((i) => i.id === itemId)!;
  // With routes switched on in Admin → Handoffs, only the teams this team may hand to are offered.
  const fromTeam = user.department || b.data!.board.overview?.department || '';
  const targets = handoffTargets(handoffAccess, fromTeam);
  const plan = item.handoff ?? null;
  const [edit, setEdit] = useState<HandoffPlan | null>(null);
  const save = async (next: HandoffPlan | null) => {
    const r = await b.updateItem(itemId, { handoff: next });
    if (r) setEdit(null);
  };
  const who = plan?.to_user ? users.find((u) => u.id === plan.to_user)?.name : null;
  return (
    <div className="handoff-box">
      <div className="row"><strong className="grow"><Icon name="handoff" size={14} /> Needs confirmation</strong>
        {!edit && user.role !== 'viewer' && (plan
          ? <><button className="link-btn" onClick={() => setEdit(plan)}>Edit</button><button className="link-btn danger-text" onClick={() => save(null)}>Remove</button></>
          : <button className="link-btn" onClick={() => setEdit({ to_user: null, to_team: '', ask: '', due_days: 3 })}>Add</button>)}
      </div>
      {!edit && (plan
        ? <p className="small">When this is done, <strong>{who ?? 'someone'}</strong>{plan.to_team ? ` (${plan.to_team})` : ''} gets a task to confirm: “{plan.ask}”. The due date comes from the rules on the Handoffs page.</p>
        : <p className="muted small">When this task is done, another department can be asked to confirm it, for example that signs arrived and are up.</p>)}
      {edit && (
        <form className="form-stack" onSubmit={(e) => { e.preventDefault(); save(edit); }}>
          <label>What should they confirm?<input autoFocus required value={edit.ask} placeholder="e.g. Signs received and posted" onChange={(e) => setEdit({ ...edit, ask: e.target.value })} /></label>
          <label>Who confirms it
            <select required value={edit.to_user ?? ''} onChange={(e) => setEdit({ ...edit, to_user: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Pick a person</option>
              {[...users].sort((x, y) => Number(y.department === edit.to_team && !!edit.to_team) - Number(x.department === edit.to_team && !!edit.to_team))
                .map((u) => <option key={u.id} value={u.id}>{u.name}{u.department ? ` · ${u.department}` : ''}</option>)}
            </select>
          </label>
          {targets ? (
            <label>Their team
              <select required value={edit.to_team} onChange={(e) => setEdit({ ...edit, to_team: e.target.value })}>
                <option value="">{targets.length ? 'Pick a department' : 'No routes for your department yet'}</option>
                {targets.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              {!targets.length && <span className="muted small">An admin sets which departments {fromTeam || 'your department'} can hand work to in Admin → Handoffs.</span>}
            </label>
          ) : (
            <label>Their department
              <select value={edit.to_team} onChange={(e) => setEdit({ ...edit, to_team: e.target.value })}>
                <option value="">No department</option>
                {[...new Set([...departments, edit.to_team].filter(Boolean))].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
          )}
          <div className="row gap"><span className="grow" /><button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary">Save</button></div>
        </form>
      )}
    </div>
  );
}

/** "Track at each clinic", and which of the project's clinics the task is for. */
function ClinicTaskEditor({ b, item }: { b: BoardApi; item: Item }) {
  const { locations: all } = useApp();
  const projectClinics = b.data!.board.overview.locations;
  const regionOf = new Map(all.map((l) => [l.name, l.region || 'Other']));
  const regions = [...new Set(projectClinics.map((l) => regionOf.get(l) || 'Other'))];
  const sc = item.clinic_scope ?? null;
  const [mode, setMode] = useState<'all' | 'regions' | 'clinics'>(sc?.regions.length ? 'regions' : sc?.locations.length ? 'clinics' : 'all');
  const save = (next: { regions: string[]; locations: string[] } | null) => b.updateItem(item.id, { clinic_scope: next });
  const toggle = (list: string[], v: string, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));
  const [planning, setPlanning] = useState(false);
  const pickMode = (m: typeof mode) => { setMode(m); if (m === 'all' || sc) save(null); };
  return <>
    <span className="info-label">Clinics</span>
    <div className="clinic-task">
      <label className="row gap-s small"><input type="checkbox" checked={!!item.per_clinic} onChange={(e) => b.updateItem(item.id, { per_clinic: e.target.checked })} />
        Track at each clinic <span className="muted">(shows on the Rollout tab)</span></label>
      {item.per_clinic && <>
        <div className="seg small" role="group" aria-label="Who marks each clinic done">
          {([[null, 'Regional manager'], ['lead', 'Clinic lead']] as const).map(([id, label]) => (
            <button key={label} type="button" className={(item.clinic_marker ?? null) === id ? 'on' : ''} aria-pressed={(item.clinic_marker ?? null) === id}
              onClick={() => b.updateItem(item.id, { clinic_marker: id })}>{label}</button>
          ))}
        </div>
        <p className="muted small">{item.clinic_marker === 'lead' ? "Each clinic's lead marks it done in My tasks, and the regional manager confirms." : "Each region's manager marks it done for their clinics in My tasks."} Set both in Admin, under Clinics. An owner set for a region or clinic marks it instead.</p>
        <div className="seg small" role="group" aria-label="Task is for">
          {([['all', 'All project clinics'], ['regions', 'Some regions'], ['clinics', 'Some clinics']] as const).map(([id, label]) => (
            <button key={id} type="button" className={mode === id ? 'on' : ''} aria-pressed={mode === id} onClick={() => pickMode(id)}>{label}</button>
          ))}
        </div>
        {mode === 'regions' && <div className="clinic-task-list">
          {regions.map((r) => <label key={r} className="row gap-s small"><input type="checkbox" checked={!!sc?.regions.includes(r)}
            onChange={(e) => { const rs = toggle(sc?.regions ?? [], r, e.target.checked); save(rs.length ? { regions: rs, locations: [] } : null); }} />{r}</label>)}
        </div>}
        {mode === 'clinics' && <div className="clinic-task-list">
          {projectClinics.map((l) => <label key={l} className="row gap-s small"><input type="checkbox" checked={!!sc?.locations.includes(l)}
            onChange={(e) => { const ls = toggle(sc?.locations ?? [], l, e.target.checked); save(ls.length ? { regions: [], locations: ls } : null); }} />{l}</label>)}
        </div>}
        {projectClinics.length > 0 && <button type="button" className="btn" onClick={() => setPlanning(true)}>Owners and dates by region…</button>}
        {planning && <PlanDialog b={b} item={item} onClose={() => setPlanning(false)} />}
        {mode !== 'all' && !sc && <p className="muted small">Tick at least one; until then the task is for every clinic in the project.</p>}
      </>}
    </div>
  </>;
}
