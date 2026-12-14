'use client';
import { askConfirm, askText } from '../dialogs';
import { useCallback, useEffect, useState } from 'react';
import type { Activity, HandoffPlan, Subtask, Update } from '@/lib/types';
import { api, attempt } from '../api';
import { Icon } from '../Icon';
import { Avatar, Cell, InlineText } from '../cells';
import { handoffTargets } from '@/lib/handoff-access';
import { useApp } from '../Shell';
import { relTime } from '../util';
import type { BoardApi } from './useBoard';
import { SendToTeamDialog } from './SendToTeam';
import { SubtaskList } from './Subtasks';
import { WaitsOn } from './WaitsOn';

export function ItemPanel({ b, itemId, onClose, initialTab }: { b: BoardApi; itemId: number; onClose: () => void; initialTab?: string | null }) {
  const data = b.data!;
  const item = data.items.find((i) => i.id === itemId)!;
  const { userById, user } = useApp();
  const [sending, setSending] = useState(false);
  const [tab, setTab] = useState<'subtasks' | 'updates' | 'info' | 'activity'>(initialTab === 'info' ? 'info' : initialTab === 'subtasks' || (item.subtask_total ?? 0) > 0 ? 'subtasks' : 'updates');
  const [subtasks, setSubtasks] = useState<Subtask[] | null>(null);
  const [updates, setUpdates] = useState<Update[] | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);

  const load = useCallback(async () => {
    const r = await attempt(api<{ updates: Update[]; activity: Activity[]; subtasks: Subtask[] }>(`/items/${itemId}`));
    if (r) { setUpdates(r.updates); setActivity(r.activity); setSubtasks(r.subtasks); }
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
            <span className="crumb" style={{ color: group?.color }}>{data.board.name} / {group?.title}</span>
            <button className="icon-btn" onClick={onClose} aria-label="Close panel"><Icon name="x" /></button>
          </div>
          <h2><InlineText value={item.name} onSave={(name) => b.updateItem(item.id, { name })} /></h2>
          {user.role !== 'viewer' && <button className="btn send-team" onClick={() => setSending(true)}><Icon name="handoff" />Send to another department</button>}
          <div className="tabs">
            {(['subtasks', 'updates', 'info', 'activity'] as const).map((t) => (
              <button key={t} className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)}>
                {t === 'subtasks' ? `Subtasks${subtasks?.length ? ` (${subtasks.filter((x) => x.done).length}/${subtasks.length})` : ''}`
                  : t === 'updates' ? `Updates${updates?.length ? ` (${updates.length})` : ''}` : t === 'info' ? 'Details' : 'Activity log'}
              </button>
            ))}
          </div>
        </header>
        <div className="panel-body">
          {tab === 'subtasks' && (subtasks === null ? <div className="spinner" /> : (
            <SubtaskList itemId={item.id} subtasks={subtasks} readOnly={user.role === 'viewer'} onChange={(next) => {
              setSubtasks(next);
              // Keep the Table's "2/5" counter in step with the list.
              b.replaceItem({ ...item, subtask_total: next.length, subtask_done: next.filter((x) => x.done).length });
            }} />
          ))}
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
              <select value={item.group_id} onChange={(e) => b.updateItem(item.id, { group_id: Number(e.target.value) })}>
                {data.groups.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
              </select>
              {data.board.columns.map((c) => (
                <div key={c.id} className="info-pair">
                  <span className="info-label">{c.title}</span>
                  <span className={`info-cell t-${c.type}`}>
                    <Cell col={c} value={item.values[c.id] ?? null} onChange={(v) => b.updateItem(item.id, { values: { [c.id]: v } })} />
                  </span>
                </div>
              ))}
              <WaitsOn b={b} item={item} />
              <HandoffEditor b={b} itemId={item.id} />
              <span className="info-label">Created</span><span className="muted">{new Date(item.created_at).toLocaleString()}</span>
              <button className="btn danger" onClick={async () => { if (await askConfirm({ title: 'Delete task', message: `Delete "${item.name}"?` })) { onClose(); b.deleteItems([item.id]); } }}><Icon name="trash" />Delete task</button>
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
            <label>Their department<input list="ho-teams" value={edit.to_team} placeholder="e.g. Operations" onChange={(e) => setEdit({ ...edit, to_team: e.target.value })} />
              <datalist id="ho-teams">{departments.map((d) => <option key={d} value={d} />)}</datalist>
            </label>
          )}
          <div className="row gap"><span className="grow" /><button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary">Save</button></div>
        </form>
      )}
    </div>
  );
}
