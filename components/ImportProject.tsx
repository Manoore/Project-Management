'use client';
import { useState } from 'react';
import { api } from './api';
import { Icon } from './Icon';
import type { Workspace } from '@/lib/types';

type Cell = string | number | boolean | null;
interface Preview {
  summary: { name: string; phases: number; tasks: number; subtasks: number; measures: number; questions: number; clinics: number; checks: number; marks: number };
  warnings: string[]; errors: string[]; workspace_id: number | null; department: string;
}

/** Reads the one-tab project sheet in the browser, shows what it will create, then creates the project. */
export function ImportProject({ workspaces, defaultWs, onCreated }: {
  workspaces: Workspace[]; defaultWs?: number; onCreated: (boardId: number) => void;
}) {
  const [rows, setRows] = useState<Cell[][] | null>(null);
  const [file, setFile] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [ws, setWs] = useState(String(defaultWs ?? workspaces[0]?.id ?? ''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const read = async (f: File | undefined) => {
    setPreview(null); setRows(null); setError('');
    if (!f) return;
    setFile(f.name); setBusy(true);
    try {
      const { default: readXlsxFile } = await import('read-excel-file/browser');
      const sheets = await readXlsxFile(f);
      const sheet = sheets.find((s) => /^project$/i.test(s.sheet)) ?? sheets[0];
      const data: Cell[][] = sheet.data.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : (c as Cell) ?? null)));
      const p = await api<Preview>('/boards/import', 'POST', { rows: data, preview: true });
      setRows(data); setPreview(p);
      if (p.workspace_id) setWs(String(p.workspace_id));
    } catch (e) {
      setError(e instanceof Error && /zip|xlsx|spreadsheet|invalid/i.test(e.message) ? 'That file could not be read. Save it as an Excel workbook (.xlsx) and try again.' : (e as Error).message);
    } finally { setBusy(false); }
  };

  const create = async () => {
    if (!rows) return;
    setBusy(true); setError('');
    try {
      const b = await api<{ id: number }>('/boards/import', 'POST', { rows, workspace_id: Number(ws) });
      onCreated(b.id);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  const s = preview?.summary;
  return (
    <div className="form-stack-auth import-project">
      <p className="muted small">Fill in the project sheet: the project, its success measures, scorecard questions, and phases with tasks. Start from the sample to get the layout right.</p>
      <div className="import-pick">
        <label className="grow">Project sheet (.xlsx)
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => read(e.target.files?.[0])} />
        </label>
        <a className="btn" href="/loomwork-project-sheet.xlsx" download="PlanAscend project sheet.xlsx"><Icon name="down" />Download sample Excel</a>
      </div>
      {busy && !preview && <p className="muted small">Reading {file}…</p>}
      {preview && s && (
        <>
          {preview.errors.length > 0 ? (
            <ul className="import-errors" role="alert">{preview.errors.map((x) => <li key={x}>{x}</li>)}</ul>
          ) : (
            <div className="import-summary" aria-label="What will be created">
              <strong>{s.name}</strong>
              <ul>
                <li>{s.phases} {s.phases === 1 ? 'phase' : 'phases'}, {s.tasks} tasks{s.subtasks ? ` and ${s.subtasks} subtasks` : ''}</li>
                <li>{s.measures} success {s.measures === 1 ? 'measure' : 'measures'}{s.questions ? `, ${s.questions} scorecard questions` : ''}</li>
                {s.clinics > 0 && <li>{s.clinics} clinics{s.marks ? `, ${s.marks} clinic boxes already marked` : ''}</li>}
                {s.checks > 0 && <li>{s.checks} tasks need a check when they are done</li>}
              </ul>
            </div>
          )}
          {preview.warnings.length > 0 && (
            <div className="import-warnings">
              <strong>Left out or changed</strong>
              <ul>{preview.warnings.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
          {preview.errors.length === 0 && (
            <>
              <label>Department
                <select value={ws} onChange={(e) => setWs(e.target.value)} aria-label="Import into department">
                  {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </label>
              <button className="btn primary" disabled={busy || !ws} onClick={create}>{busy ? 'Creating…' : 'Create project'}</button>
            </>
          )}
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
