'use client';
import { useState } from 'react';
import { api } from './api';
import { choiceNamed, departmentChoices, departmentId } from './departments';
import { useApp } from './Shell';
import { Icon } from './Icon';
import type { Workspace } from '@/lib/types';

type Cell = string | number | boolean | null;
type Summary = { name: string; phases: number; tasks: number; subtasks: number; measures: number; questions: number; clinics: number; checks: number; marks: number; clinicTasks?: number; byLead?: number };
interface SheetPreview { sheet: string; summary: Summary; warnings: string[]; errors: string[]; workspace_id: number | null; department: string }
interface Preview { projects: SheetPreview[]; skipped: string[] }
type Sheet = { name: string; rows: Cell[][] };

/**
 * Reads an Excel workbook in the browser: each tab with a project sheet on it becomes a project.
 * Shows what each will create, then creates them all. The file itself is never uploaded or kept.
 */
export function ImportProject({ workspaces, defaultWs, onCreated }: {
  workspaces: Workspace[]; defaultWs?: number; onCreated: (boardId: number) => void;
}) {
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [file, setFile] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const { departments, user } = useApp();
  const choices = departmentChoices(departments, workspaces, defaultWs);
  const fallback = defaultWs ? String(defaultWs) : choiceNamed(choices, user.department) ?? choices[0]?.value ?? '';
  const [ws, setWs] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<{ id: number; name: string }[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const read = async (f: File | undefined) => {
    setPreview(null); setSheets(null); setError(''); setCreated(null);
    if (!f) return;
    setFile(f.name); setBusy(true);
    try {
      const { default: readXlsxFile } = await import('read-excel-file/browser');
      const tabs = await readXlsxFile(f);
      const all: Sheet[] = tabs.map((t) => ({
        name: t.sheet,
        rows: t.data.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : (c as Cell) ?? null))),
      }));
      const p = await api<Preview>('/boards/import', 'POST', { sheets: all, preview: true });
      const used = all.filter((t) => p.projects.some((x) => x.sheet === t.name));
      setSheets(used); setPreview(p);
      setWs(Object.fromEntries(p.projects.map((x) => [x.sheet, choiceNamed(choices, x.department) ?? fallback])));
    } catch (e) {
      setError(e instanceof Error && /zip|xlsx|spreadsheet|invalid/i.test(e.message) ? 'That file could not be read. Save it as an Excel workbook (.xlsx) and try again.' : (e as Error).message);
    } finally { setBusy(false); }
  };

  const create = async () => {
    if (!sheets || !preview) return;
    setBusy(true); setError('');
    try {
      const picked = new Map<string, number>();
      for (const t of sheets) { const v = ws[t.name] || fallback; if (!picked.has(v)) picked.set(v, await departmentId(v)); }
      const r = await api<{ id: number; ids: number[] }>('/boards/import', 'POST', {
        sheets: sheets.map((t) => ({ ...t, workspace_id: picked.get(ws[t.name] || fallback) })),
      });
      if (r.ids.length === 1) onCreated(r.ids[0]);
      else { setCreated(r.ids.map((id, i) => ({ id, name: preview.projects[i]?.summary.name ?? `Project ${i + 1}` }))); setBusy(false); }
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  const many = (preview?.projects.length ?? 0) > 1;
  const blocked = preview?.projects.some((x) => x.errors.length) ?? true;
  if (created) {
    return (
      <div className="form-stack-auth import-project">
        <p role="status"><strong>{created.length} projects created.</strong></p>
        <ul className="import-created">{created.map((c) => <li key={c.id}><a href={`/boards/${c.id}`}>{c.name}</a></li>)}</ul>
      </div>
    );
  }
  return (
    <div className="form-stack-auth import-project">
      <p className="muted small">Fill in the project sheet: the project, its success measures, scorecard questions, and phases with tasks. Start from the sample to get the layout right. For several projects, copy the Project tab once per project in the same file: each tab becomes its own project.</p>
      <div className="import-pick">
        <label className="grow">Project sheet (.xlsx)
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => read(e.target.files?.[0])} />
        </label>
        <a className="btn" href="/planascend-project-sheet.xlsx" download="PlanAscend project sheet.xlsx"><Icon name="down" />Download sample Excel</a>
      </div>
      {busy && !preview && <p className="muted small">Reading {file}…</p>}
      {preview && (
        <>
          {many && <p className="small"><strong>{preview.projects.length} projects</strong> in this file{preview.skipped.length ? `; skipped ${preview.skipped.length === 1 ? 'tab' : 'tabs'} with no project: ${preview.skipped.join(', ')}` : ''}.</p>}
          {preview.projects.map((x) => (
            <div key={x.sheet} className={many ? 'import-sheet' : undefined}>
              {many && <div className="muted small">Tab: {x.sheet}</div>}
              <SheetSummary p={x} />
              {x.errors.length === 0 && (
                <label>Department{many ? ` for ${x.summary.name}` : ''}
                  <select value={ws[x.sheet] ?? fallback} onChange={(e) => setWs({ ...ws, [x.sheet]: e.target.value })} aria-label={many ? `Department for ${x.summary.name}` : 'Import into department'}>
                    {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </label>
              )}
            </div>
          ))}
          {blocked && many && <p className="form-error">Fix the tabs with problems and pick the file again. Nothing is created until every tab is ready.</p>}
          {!blocked && <button className="btn primary" disabled={busy} onClick={create}>{busy ? 'Creating…' : many ? `Create ${preview.projects.length} projects` : 'Create project'}</button>}
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

function SheetSummary({ p }: { p: SheetPreview }) {
  const s = p.summary;
  return (
    <>
      {p.errors.length > 0 ? (
        <ul className="import-errors" role="alert">{p.errors.map((x) => <li key={x}>{x}</li>)}</ul>
      ) : (
        <div className="import-summary" aria-label={`What will be created${s.name ? `: ${s.name}` : ''}`}>
          <strong>{s.name}</strong>
          <ul>
            <li>{s.phases} {s.phases === 1 ? 'phase' : 'phases'}, {s.tasks} tasks{s.subtasks ? ` and ${s.subtasks} subtasks` : ''}</li>
            <li>{s.measures} success {s.measures === 1 ? 'measure' : 'measures'}{s.questions ? `, ${s.questions} scorecard questions` : ''}</li>
            {s.clinics > 0 && <li>{s.clinics} clinics{s.marks ? `, ${s.marks} clinic boxes already marked` : ''}</li>}
            {!!s.clinicTasks && <li>{s.clinicTasks} {s.clinicTasks === 1 ? 'task is' : 'tasks are'} tracked at each clinic{s.byLead ? `, ${s.byLead} marked done by clinic leads` : ''}</li>}
            {s.checks > 0 && <li>{s.checks} tasks need a check when they are done</li>}
          </ul>
        </div>
      )}
      {p.warnings.length > 0 && (
        <div className="import-warnings">
          <strong>Left out or changed</strong>
          <ul>{p.warnings.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
    </>
  );
}
