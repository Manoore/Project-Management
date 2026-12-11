'use client';
import { useRef, useState } from 'react';
import type { Subtask } from '@/lib/types';
import { api, attempt } from '../api';
import { Avatar, InlineText } from '../cells';
import { Icon } from '../Icon';
import { useApp } from '../Shell';
import { shortDate, todayStr } from '../util';

/** A task's checklist: add with Enter, tick to finish, give each step a person and a date. */
export function SubtaskList({ itemId, subtasks, readOnly, onChange }: {
  itemId: number; subtasks: Subtask[]; readOnly: boolean; onChange: (next: Subtask[]) => void;
}) {
  const { users, userById } = useApp();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  // Requests resolve later: always build on the newest list, so a pending add can't undo an edit made meanwhile.
  const latest = useRef(subtasks);
  latest.current = subtasks;
  const apply = (fn: (cur: Subtask[]) => Subtask[]) => { latest.current = fn(latest.current); onChange(latest.current); };
  const done = subtasks.filter((s) => s.done).length;
  const today = todayStr();

  const add = async () => {
    const name = draft.trim();
    if (!name || busy) return;
    setBusy(true);
    const s = await attempt(api<Subtask>(`/items/${itemId}/subtasks`, 'POST', { name }));
    setBusy(false);
    if (s) { apply((cur) => [...cur, s]); setDraft(''); }
  };
  const patch = async (s: Subtask, p: Partial<Subtask>) => {
    apply((cur) => cur.map((x) => (x.id === s.id ? { ...x, ...p } : x)));
    const r = await attempt(api<Subtask>(`/subtasks/${s.id}`, 'PATCH', p));
    if (!r) apply((cur) => cur.map((x) => (x.id === s.id ? s : x)));
  };
  const remove = async (s: Subtask) => {
    apply((cur) => cur.filter((x) => x.id !== s.id));
    if (!await attempt(api(`/subtasks/${s.id}`, 'DELETE'))) apply((cur) => [...cur, s].sort((a, z) => a.position - z.position));
  };

  return (
    <div className="subtasks">
      <div className="row between">
        <strong>{subtasks.length ? `${done} of ${subtasks.length} done` : 'Break this task into smaller steps'}</strong>
      </div>
      {subtasks.length > 0 && (
        <div className="ov-progress"><div style={{ width: `${(done / subtasks.length) * 100}%`, background: 'var(--accent)' }} /></div>
      )}
      <ul>
        {subtasks.map((s) => (
          <li key={s.id} className={s.done ? 'done' : ''}>
            <input type="checkbox" checked={s.done} disabled={readOnly} aria-label={`Done: ${s.name}`} onChange={(e) => patch(s, { done: e.target.checked })} />
            <span className="grow">{readOnly ? s.name : <InlineText value={s.name} onSave={(name) => name.trim() && patch(s, { name: name.trim() })} />}</span>
            {s.assignee && <Avatar user={userById.get(s.assignee)} size={22} />}
            <select className="sub-person" aria-label={`Person for ${s.name}`} disabled={readOnly} value={s.assignee ?? ''}
              onChange={(e) => patch(s, { assignee: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Nobody</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <label className={`sub-due ${s.due && !s.done && s.due < today ? 'overdue' : ''}`} title="Due date">
              {s.due ? shortDate(s.due) : <Icon name="calendar" size={14} />}
              <input type="date" aria-label={`Due date for ${s.name}`} disabled={readOnly} value={s.due ?? ''} onChange={(e) => patch(s, { due: e.target.value || null })} />
            </label>
            {!readOnly && <button className="icon-btn" aria-label={`Remove ${s.name}`} onClick={() => remove(s)}><Icon name="x" size={14} /></button>}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <input className="sub-add" placeholder="+ Add a subtask and press Enter" aria-label="Add subtask" value={draft} maxLength={255}
          onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
      )}
    </div>
  );
}
