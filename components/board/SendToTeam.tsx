'use client';
import { useState } from 'react';
import { api, attempt, toast } from '../api';
import { Modal } from '../Popover';
import { useApp } from '../Shell';
import { handoffTargets } from '@/lib/handoff-access';
import type { BoardApi } from './useBoard';

const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/** The form for sending a task to another team now: who, what they need to do, by when, and any notes. */
export function SendToTeamDialog({ b, itemId, onClose, onSent }: { b: BoardApi; itemId: number; onClose: () => void; onSent: () => void }) {
  const { users, departments, user, handoffAccess } = useApp();
  const item = b.data!.items.find((i) => i.id === itemId)!;
  const fromTeam = user.department || b.data!.board.overview?.department || '';
  const routed = handoffTargets(handoffAccess, fromTeam);
  // Teams on offer: the allowed routes when Admin limits them, otherwise every department and every team people are on.
  const teams = routed ?? [...new Set([...departments, ...users.map((u) => u.department).filter(Boolean)])].sort();
  const [f, setF] = useState({ to_team: '', to_user: 0, ask: '', due: inDays(3), note: '' });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const onTeam = users.filter((u) => u.department === f.to_team);
  const others = users.filter((u) => u.department !== f.to_team && u.id !== user.id);

  const submit = async () => {
    setBusy(true);
    const r = await attempt(api<{ to: string }>(`/items/${itemId}/handoff`, 'POST', { ...f, to_user: f.to_user || null }));
    setBusy(false);
    if (!r) return;
    toast(`Sent to ${r.to}. They have a task to do it, and you'll hear back when it's done.`);
    await b.load();
    onSent();
  };

  return (
    <Modal title="Send to another department" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <p className="muted small">Sending <strong>{item.name}</strong>. The person you pick gets a task on their list and a notification. When they finish it or answer on the Handoffs page, you&apos;re told.</p>
        <fieldset className="idea-form" disabled={busy}>
          <label>Team
            <select required autoFocus aria-label="Department" value={f.to_team} onChange={(e) => set({ to_team: e.target.value, to_user: 0 })}>
              <option value="">{teams.length ? 'Pick a department' : 'No departments yet'}</option>
              {teams.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label>Person
            <select required aria-label="Person" value={f.to_user || ''} onChange={(e) => set({ to_user: Number(e.target.value) || 0 })}>
              <option value="">Pick a person</option>
              {onTeam.length > 0 && <optgroup label={f.to_team}>{onTeam.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</optgroup>}
              <optgroup label={onTeam.length ? 'Everyone else' : 'Everyone'}>{others.map((u) => <option key={u.id} value={u.id}>{u.name}{u.department ? ` · ${u.department}` : ''}</option>)}</optgroup>
            </select>
          </label>
          <label className="span2">What do you need from them?
            <input required maxLength={300} value={f.ask} placeholder="e.g. Install the new signs at each clinic" onChange={(e) => set({ ask: e.target.value })} />
          </label>
          <label>Due by<input type="date" required value={f.due} min={inDays(0)} onChange={(e) => set({ due: e.target.value })} /></label>
          <span />
          <label className="span2">Notes and details
            <textarea rows={4} maxLength={2000} value={f.note} placeholder="Anything they need to know: links, quantities, who to call" onChange={(e) => set({ note: e.target.value })} />
          </label>
        </fieldset>
        {routed && !routed.length && <p className="muted small">{fromTeam || 'Your department'} has no handoff routes yet. An admin sets them in Admin → Handoffs.</p>}
        <div className="row gap idea-actions">
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
        </div>
      </form>
    </Modal>
  );
}
