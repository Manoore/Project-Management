'use client';
import { useState } from 'react';
import { api } from './api';
import { choiceNamed, departmentChoices, departmentId, EMPTY_LIST } from './departments';
import { ImportProject } from './ImportProject';
import { Modal } from './Popover';
import { useApp } from './Shell';
import type { Workspace } from '@/lib/types';

/** Names a new project and picks its department from the company's list. */
export function NewProjectDialog({ workspaces, defaultWs, onClose, onCreated }: {
  workspaces: Workspace[]; defaultWs?: number; onClose: () => void; onCreated: (boardId: number) => void;
}) {
  const [name, setName] = useState('');
  const { departments, user } = useApp();
  const choices = departmentChoices(departments, workspaces, defaultWs);
  const [ws, setWs] = useState(defaultWs ? String(defaultWs) : choiceNamed(choices, user.department) ?? choices[0]?.value ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'blank' | 'import'>('blank');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true); setError('');
    try {
      const board = await api<{ id: number }>('/boards', 'POST', { workspace_id: await departmentId(ws), name: name.trim() });
      onCreated(board.id);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <Modal title="New project" onClose={onClose}>
      <div className="seg new-mode" role="group" aria-label="How to start">
        <button type="button" className={mode === 'blank' ? 'on' : ''} aria-pressed={mode === 'blank'} onClick={() => setMode('blank')}>Start blank</button>
        <button type="button" className={mode === 'import' ? 'on' : ''} aria-pressed={mode === 'import'} onClick={() => setMode('import')}>Import from Excel</button>
      </div>
      {mode === 'import' ? <ImportProject workspaces={workspaces} defaultWs={defaultWs} onCreated={onCreated} /> : (
      <form className="form-stack-auth" onSubmit={submit}>
        <label>Project name
          <input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Open the Elm Grove clinic" />
        </label>
        <label>Department
          <select value={ws} onChange={(e) => setWs(e.target.value)} aria-label="Department">
            {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        {!choices.length && <p className="small">{EMPTY_LIST}</p>}
        <p className="muted small">The project is listed under its department in the sidebar. You can fill in the goal, owner and dates on the project&apos;s Overview next.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy || !name.trim() || !ws}>{busy ? 'Creating…' : 'Create project'}</button>
      </form>
      )}
    </Modal>
  );
}
