'use client';
import { useRef, useState } from 'react';
import { api } from './api';
import { ImportProject } from './ImportProject';
import { Modal } from './Popover';
import type { Workspace } from '@/lib/types';

/** Names a new project and picks the workspace it belongs to (or starts a new one). */
export function NewProjectDialog({ workspaces, defaultWs, onClose, onCreated }: {
  workspaces: Workspace[]; defaultWs?: number; onClose: () => void; onCreated: (boardId: number) => void;
}) {
  const [name, setName] = useState('');
  const [ws, setWs] = useState(String(defaultWs ?? workspaces[0]?.id ?? 'new'));
  const [wsName, setWsName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'blank' | 'import'>('blank');
  // A workspace made on an earlier try is reused, so a failed project save never leaves duplicates.
  const made = useRef<{ name: string; id: number } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true); setError('');
    try {
      let workspaceId = Number(ws);
      if (ws === 'new') {
        const wsLabel = wsName.trim() || 'My department';
        if (made.current?.name !== wsLabel) made.current = { name: wsLabel, id: (await api<{ id: number }>('/workspaces', 'POST', { name: wsLabel })).id };
        workspaceId = made.current.id;
      }
      const board = await api<{ id: number }>('/boards', 'POST', { workspace_id: workspaceId, name: name.trim() });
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
            {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            <option value="new">+ New department…</option>
          </select>
        </label>
        {ws === 'new' && (
          <label>New department name
            <input maxLength={80} value={wsName} onChange={(e) => setWsName(e.target.value)} placeholder="e.g. Operations" />
          </label>
        )}
        <p className="muted small">A department is a folder for related projects, like Operations or Marketing. You can fill in the goal, owner and dates on the project&apos;s Overview next.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create project'}</button>
      </form>
      )}
    </Modal>
  );
}
