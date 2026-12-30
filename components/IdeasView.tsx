'use client';
import { askConfirm, askText } from './dialogs';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { IDEA_KINDS, IDEA_STAGES, type Idea, type IdeaStage } from '@/lib/types';
import { departmentChoices, departmentId } from './departments';
import { api, attempt, toast } from './api';
import { Avatar } from './cells';
import { Icon } from './Icon';
import { Modal } from './Popover';
import { useApp } from './Shell';
import { onColor, relTime } from './util';

const PRIORITIES = [
  { id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'critical', label: 'Critical' },
] as const;

export function IdeasView() {
  const { user, userById } = useApp();
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [stage, setStage] = useState<IdeaStage | 'all'>('all');
  const [kind, setKind] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Idea | 'new' | null>(null);
  const [newProject, setNewProject] = useState(false);
  const canEdit = user.role !== 'viewer';

  useEffect(() => { api<Idea[]>('/ideas').then(setIdeas).catch((e) => { toast(e.message); setIdeas([]); }); }, []);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of ideas ?? []) m.set(i.stage, (m.get(i.stage) ?? 0) + 1);
    return m;
  }, [ideas]);
  const list = (ideas ?? []).filter((i) => (stage === 'all' || i.stage === stage) && (kind === 'all' || i.kind === kind)
    && (!search || `${i.title} ${i.description}`.toLowerCase().includes(search.toLowerCase())));

  const upsert = (idea: Idea) => setIdeas((x) => {
    const rest = (x ?? []).filter((i) => i.id !== idea.id);
    return [idea, ...rest];
  });

  return (
    <div className="page-pad ideas">
      <div className="row between">
        <h1>Ideas</h1>
        {canEdit && (
          <div className="row gap">
            <button className="btn" onClick={() => setNewProject(true)}><Icon name="board" />New project</button>
            <button className="btn primary" onClick={() => setOpen('new')}><Icon name="plus" />New idea</button>
          </div>
        )}
      </div>
      <p className="muted">Collect project and feature ideas that haven&apos;t started yet. When one is ready, turn it into a project in one click.</p>
      <div className="tabs">
        <button className={stage === 'all' ? 'tab active' : 'tab'} onClick={() => setStage('all')}>All <span className="muted small">{ideas?.length ?? 0}</span></button>
        {IDEA_STAGES.map((s) => (
          <button key={s.id} className={stage === s.id ? 'tab active' : 'tab'} onClick={() => setStage(s.id)}>
            <span className="dot" style={{ background: s.color }} />{s.label} <span className="muted small">{counts.get(s.id) ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="toolbar">
        <div className="search"><Icon name="search" size={15} /><input placeholder="Search ideas" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search ideas" /></div>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type">
          <option value="all">All types</option>
          {IDEA_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      </div>
      {!ideas ? <div className="spinner" /> : !list.length ? (
        <div className="empty-view"><Icon name="bolt" size={28} /><p>{ideas.length ? 'No ideas match these filters.' : 'No ideas yet. Add the first one.'}</p></div>
      ) : (
        <div className="idea-grid">
          {list.map((i) => {
            const st = IDEA_STAGES.find((s) => s.id === i.stage)!;
            const owner = i.owner_id ? userById.get(i.owner_id) : undefined;
            return (
              <button key={i.id} className="idea-card" onClick={() => setOpen(i)}>
                <div className="row between">
                  <span className="pill tiny" style={{ background: st.color, color: onColor(st.color) }}>{st.label}</span>
                  <span className="muted small">{IDEA_KINDS.find((k) => k.id === i.kind)?.label} · {i.priority}</span>
                </div>
                <h3>{i.title}</h3>
                {i.description && <p className="idea-desc">{i.description}</p>}
                <div className="row between">
                  <span className="row gap-s">{owner ? <><Avatar user={owner} size={22} /><span className="small">{owner.name}</span></> : <span className="muted small">No owner</span>}</span>
                  {i.board_id ? <span className="small idea-linked"><Icon name="board" size={13} /> {i.board_name ?? 'Project'}</span> : <span className="muted small">{relTime(i.updated_at)}</span>}
                </div>
              </button>
            );
          })}
        </div>
      )}
      {open && <IdeaDialog idea={open === 'new' ? null : open} canEdit={canEdit} onClose={() => setOpen(null)} onSaved={(i) => { upsert(i); setOpen(i); }}
        onDeleted={(id) => { setIdeas((x) => x?.filter((i) => i.id !== id) ?? x); setOpen(null); }} />}
      {newProject && <NewProjectDialog onClose={() => setNewProject(false)} />}
    </div>
  );
}

function IdeaDialog({ idea, canEdit, onClose, onSaved, onDeleted }: {
  idea: Idea | null; canEdit: boolean; onClose: () => void; onSaved: (i: Idea) => void; onDeleted: (id: number) => void;
}) {
  const { users, workspaces, departments, reload } = useApp();
  const choices = departmentChoices(departments, workspaces, idea?.workspace_id);
  const router = useRouter();
  const [f, setF] = useState({
    title: idea?.title ?? '', description: idea?.description ?? '', kind: idea?.kind ?? 'project', stage: idea?.stage ?? 'idea',
    priority: idea?.priority ?? 'medium', owner_id: idea?.owner_id ?? '', workspace_id: String(idea?.workspace_id ?? choices[0]?.value ?? ''),
    details: idea?.details ?? {} as Record<string, string>,
  });
  const [busy, setBusy] = useState(false);
  const [convertName, setConvertName] = useState(idea?.title ?? '');
  const [newField, setNewField] = useState('');
  const set = (k: keyof typeof f, v: unknown) => setF({ ...f, [k]: v });
  const converted = !!idea?.board_id;

  const save = async () => {
    setBusy(true);
    const payload = { ...f, stage: f.stage === 'converted' ? undefined : f.stage, owner_id: f.owner_id || null, workspace_id: f.workspace_id ? await attempt(departmentId(f.workspace_id)) : null };
    const r = await attempt(idea ? api<Idea>(`/ideas/${idea.id}`, 'PATCH', payload) : api<Idea>('/ideas', 'POST', payload));
    setBusy(false);
    if (r) { onSaved(r); toast(idea ? 'Idea saved' : 'Idea added'); if (!idea) onClose(); }
  };
  const convert = async () => {
    if (!idea || !f.workspace_id) return;
    setBusy(true);
    const ws = await attempt(departmentId(f.workspace_id));
    if (!ws) { setBusy(false); return; }
    await attempt(api(`/ideas/${idea.id}`, 'PATCH', { ...f, stage: undefined, owner_id: f.owner_id || null, workspace_id: ws }));
    const r = await attempt(api<{ board_id: number }>(`/ideas/${idea.id}/convert`, 'POST', { workspace_id: ws, name: convertName || f.title }));
    setBusy(false);
    if (r) { await reload(); toast('Project created'); router.push(`/boards/${r.board_id}`); }
  };
  const remove = async () => {
    if (idea && await askConfirm({ title: 'Delete idea', message: `Delete the idea "${idea.title}"?` }) && await attempt(api(`/ideas/${idea.id}`, 'DELETE'))) onDeleted(idea.id);
  };

  return (
    <Modal title={idea ? 'Idea' : 'New idea'} onClose={onClose} wide>
      <fieldset className="idea-form" disabled={!canEdit}>
        <label className="span2">Title<input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="What's the idea?" autoFocus={!idea} /></label>
        <label className="span2">Description<textarea rows={4} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="Problem, goal, who it helps" /></label>
        <label>Type<select value={f.kind} onChange={(e) => set('kind', e.target.value)}>{IDEA_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
        <label>Stage
          <select value={f.stage} onChange={(e) => set('stage', e.target.value)} disabled={converted}>
            {IDEA_STAGES.filter((s) => s.id !== 'converted' || converted).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label>Priority<select value={f.priority} onChange={(e) => set('priority', e.target.value)}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        <label>Owner<select value={f.owner_id} onChange={(e) => set('owner_id', e.target.value ? Number(e.target.value) : '')}><option value="">Nobody yet</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <label>Department<select value={f.workspace_id} onChange={(e) => set('workspace_id', e.target.value)}>{choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
        <span />
        {Object.entries(f.details).map(([k, v]) => (
          <label key={k} className="span2">
            <span className="row between">{k}{canEdit && <button type="button" className="link-btn small" onClick={() => { const d = { ...f.details }; delete d[k]; set('details', d); }}>Remove field</button>}</span>
            <textarea rows={2} value={v} onChange={(e) => set('details', { ...f.details, [k]: e.target.value })} />
          </label>
        ))}
        {canEdit && (
          <div className="span2 row gap">
            <input className="grow" placeholder="Add a field, e.g. Budget estimate" value={newField} onChange={(e) => setNewField(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && newField.trim()) { e.preventDefault(); set('details', { ...f.details, [newField.trim()]: '' }); setNewField(''); } }} aria-label="New field name" />
            <button type="button" className="btn ghost" disabled={!newField.trim()} onClick={() => { set('details', { ...f.details, [newField.trim()]: '' }); setNewField(''); }}><Icon name="plus" />Add field</button>
          </div>
        )}
      </fieldset>
      {canEdit && (
        <div className="row gap idea-actions">
          <button className="btn primary" disabled={busy || !f.title.trim()} onClick={save}>{idea ? 'Save' : 'Add idea'}</button>
          {idea && <button className="btn danger" onClick={remove}><Icon name="trash" />Delete</button>}
        </div>
      )}
      {idea && (
        <div className="convert-box">
          {converted ? (
            <p>This idea is now a project: <Link href={`/boards/${idea.board_id}`}><strong>{idea.board_name ?? 'open board'}</strong></Link></p>
          ) : canEdit ? (
            <>
              <h3>Ready to start?</h3>
              <p className="muted small">Creates a project in the chosen department, copies the description and fields onto it, and marks this idea as a project.</p>
              <div className="row gap">
                <input className="grow" value={convertName} onChange={(e) => setConvertName(e.target.value)} placeholder="Project name" aria-label="Project name" />
                <button className="btn primary" disabled={busy || !f.workspace_id} onClick={convert}><Icon name="board" />Make it a project</button>
              </div>
            </>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const { workspaces, departments, reload } = useApp();
  const choices = departmentChoices(departments, workspaces);
  const router = useRouter();
  const [name, setName] = useState('');
  const [ws, setWs] = useState(choices[0]?.value ?? '');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    const r = await attempt(departmentId(ws).then((id) => api<{ id: number }>('/boards', 'POST', { workspace_id: id, name })));
    setBusy(false);
    if (r) { await reload(); router.push(`/boards/${r.id}`); }
  };
  return (
    <Modal title="New project" onClose={onClose}>
      <div className="form-stack-auth">
        <label>Project name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Department<select value={ws} onChange={(e) => setWs(e.target.value)}>{choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
        <button className="btn primary" disabled={busy || !name.trim() || !ws} onClick={create}>Create project</button>
      </div>
    </Modal>
  );
}
