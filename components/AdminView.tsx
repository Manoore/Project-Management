'use client';
import { askConfirm, askText } from './dialogs';
import Link from 'next/link';
import { useBoard } from './board/useBoard';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EMAIL_PREFS, type Automation, type Board, type CustomRole, type Group, type HandoffAccess, type HandoffRoute, type Label, type Location, type Role, type Settings, type User } from '@/lib/types';
import { api, attempt, toast } from './api';
import { askDepartment } from './departments';
import { Avatar, InlineText } from './cells';
import { Icon } from './Icon';
import { useApp } from './Shell';
import { FEATURES, SHOW_GOALS } from '@/lib/features';
import { AutomationsDialog, describe } from './board/Automations';
import { relTime } from './util';
import { isBlockedLabel } from '@/lib/health';

type AdminUser = User & { created_at: string; last_sign_in: string | null };
type AdminWorkspace = { id: number; name: string; color: string; boards: number; items: number };
type AdminAutomation = Automation & { board_name: string; columns: Board['columns']; groups: Pick<Group, 'id' | 'title'>[] | null };
type Data = { settings: Settings; roles: CustomRole[]; users: AdminUser[]; workspaces: AdminWorkspace[]; automations: AdminAutomation[]; unplaced: { id: number; name: string }[]; mail: boolean; signupEnvLocked: boolean };

const TABS = [
  { id: 'members', name: 'Members', icon: 'person' },
  { id: 'roles', name: 'Roles', icon: 'user' },
  { id: 'access', name: 'Sign-up & access', icon: 'user' },
  { id: 'workspaces', name: 'Departments', icon: 'folder' },
  { id: 'automations', name: 'Automation rules', icon: 'bolt' },
  { id: 'lists', name: 'Dropdown lists', icon: 'table' },
  { id: 'handoffs', name: 'Handoffs', icon: 'handoff' },
  { id: 'general', name: 'General', icon: 'dashboard' },
  { id: 'trash', name: 'Trash', icon: 'trash' },
  { id: 'audit', name: 'Activity log', icon: 'clock' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const ROLE_HELP: Record<Role, string> = {
  admin: 'Everything, plus this Admin page',
  member: 'Create and edit projects, tasks and dashboards',
  viewer: 'View only; can post nothing and change nothing',
};

export function AdminView() {
  const { user, reload } = useApp();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('members');
  const load = useCallback(async () => {
    try { setData(await api<Data>('/admin')); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t && TABS.some((x) => x.id === t)) setTab(t as Tab);
  }, []);

  if (user.role !== 'admin') return <div className="page-pad"><h1>Admin</h1><p className="muted">Only admins can open this page. Ask an admin to change your role.</p></div>;
  if (error) return <div className="page-pad"><h1>Admin</h1><p className="muted">{error}</p></div>;
  if (!data) return <div className="center-screen"><div className="spinner" /></div>;

  const saveSettings = async (patch: Partial<Settings>) => {
    const s = await attempt(api<Settings>('/admin/settings', 'PATCH', patch));
    if (s) { setData((d) => d && { ...d, settings: s }); toast('Settings saved'); reload(); }
  };
  const renamePlace = async (kind: 'clinic' | 'region', from: string, to: string) => {
    const r = await attempt(api<{ locations: Location[]; regionManagers: Record<string, number> }>('/admin/locations', 'POST', { kind, from, to }));
    if (r) {
      setData((d) => d && { ...d, settings: { ...d.settings, locations: r.locations, regionManagers: r.regionManagers } }); toast(`${kind === 'clinic' ? 'Clinic' : 'Region'} renamed everywhere`); reload(); }
  };

  return (
    <div className="page-pad admin">
      <h1>Admin</h1>
      <p className="muted">Manage people, access rules, departments and automation rules for this site.</p>
      <div className="tabs">
        {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => setTab(t.id)}><Icon name={t.icon} size={15} />{t.name}</button>)}
      </div>
      <div className="admin-body">
        {tab === 'members' && <Members data={data} reload={load} save={saveSettings} />}
        {tab === 'roles' && <><PagesOff data={data} save={saveSettings} /><Roles data={data} reload={async () => { await load(); await reload(); }} /></>}
        {tab === 'access' && <Access data={data} save={saveSettings} />}
        {tab === 'workspaces' && <Workspaces data={data} reload={async () => { await load(); await reload(); }} />}
        {tab === 'automations' && <Rules data={data} reload={load} />}
        {tab === 'lists' && <Lists data={data} save={saveSettings} rename={renamePlace} />}
        {tab === 'handoffs' && <HandoffSettings data={data} save={saveSettings} />}
        {tab === 'general' && <General data={data} save={saveSettings} />}
        {tab === 'trash' && <Trash onRestored={async () => { await load(); await reload(); }} />}
        {tab === 'audit' && <AuditLog />}
      </div>
    </div>
  );
}

function Members({ data, reload, save }: { data: Data; reload: () => Promise<void>; save: (p: Partial<Settings>) => void }) {
  const { user: me, reload: reloadApp } = useApp();
  const [links, setLinks] = useState<Record<number, string>>({});
  const [q, setQ] = useState('');
  const setRole = async (u: AdminUser, value: string) => {
    // "r:<id>" picks a custom role; the others are the built-in roles.
    const custom = value.startsWith('r:') ? data.roles.find((r) => r.id === Number(value.slice(2))) : null;
    const patch = custom ? { custom_role_id: custom.id } : { role: value as Role, custom_role_id: null };
    if (await attempt(api(`/admin/users/${u.id}`, 'PATCH', patch))) {
      await reload(); reloadApp();
      toast(`${u.name} is now ${custom ? custom.name : value === 'admin' ? 'an admin' : `a ${value}`}`);
    }
  };
  const remove = async (u: AdminUser) => {
    if (!await askConfirm({ title: 'Remove member', message: `Remove ${u.name}? They'll lose access and be unassigned from every task. This can't be undone.`, action: 'Remove' })) return;
    if (await attempt(api(`/admin/users/${u.id}`, 'DELETE'))) { await reload(); reloadApp(); }
  };
  const link = async (u: AdminUser) => {
    const r = await attempt(api<{ url: string }>('/auth/reset-link', 'POST', { user_id: u.id }));
    if (r) setLinks({ ...links, [u.id]: r.url });
  };
  const setManager = async (u: AdminUser, value: string) => {
    if (await attempt(api(`/people/${u.id}`, 'PATCH', { manager_id: value ? Number(value) : null }))) {
      await reload(); reloadApp();
      const m = data.users.find((x) => x.id === Number(value));
      toast(m ? `${u.name} now reports to ${m.name}` : `${u.name} reports to nobody`);
    }
  };
  const setDepartment = async (u: AdminUser, department: string) => {
    if (await attempt(api(`/people/${u.id}`, 'PATCH', { department }))) {
      await reload(); reloadApp();
      toast(department ? `${u.name} is now in ${department}` : `${u.name} has no department`);
    }
  };
  const list = data.users.filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section>
      <div className="row between admin-head">
        <h2>{data.users.length} members</h2>
        <div className="search"><Icon name="search" size={15} /><input placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      <p className="muted small">People join by signing up at <code>/signup</code>, subject to the rules under Sign-up &amp; access. Reports to sets the chain from the CEO down, so managers can see their whole org with the My org filter. {Object.entries(ROLE_HELP).map(([r, h]) => <span key={r}><strong>{r}</strong>: {h}. </span>)}</p>
      <DepartmentLimit data={data} save={save} />
      <table className="admin-table">
        <thead><tr><th>Person</th><th>Role</th><th>Department</th><th>Reports to</th><th>Joined</th><th>Last sign-in</th><th /></tr></thead>
        <tbody>
          {list.map((u) => (
            <>
              <tr key={u.id}>
                <td><span className="row gap"><Avatar user={u} size={30} /><span><strong>{u.name}</strong>{u.id === me.id && <span className="muted small"> (you)</span>}<span className="muted small block">{u.email}</span></span></span></td>
                <td>
                  <select value={u.custom_role_id && u.role !== 'admin' ? `r:${u.custom_role_id}` : u.role} onChange={(e) => setRole(u, e.target.value)} aria-label={`Role for ${u.name}`}>
                    <option value="admin">Admin</option><option value="member">Member</option><option value="viewer">Viewer</option>
                    {data.roles.length > 0 && <optgroup label="Your roles">{data.roles.map((r) => <option key={r.id} value={`r:${r.id}`}>{r.name}</option>)}</optgroup>}
                  </select>
                </td>
                <td>
                  <select value={u.department} onChange={(e) => setDepartment(u, e.target.value)} aria-label={`Department for ${u.name}`}>
                    <option value="">No department</option>
                    {[...new Set([...data.settings.departments, u.department].filter(Boolean))].map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </td>
                <td>
                  <select value={u.manager_id ?? ''} onChange={(e) => setManager(u, e.target.value)} aria-label={`${u.name} reports to`}>
                    <option value="">Nobody (top)</option>
                    {data.users.filter((x) => x.id !== u.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </td>
                <td className="muted small">{new Date(u.created_at).toLocaleDateString()}</td>
                <td className="muted small">{u.last_sign_in ? relTime(u.last_sign_in) : 'Never'}</td>
                <td className="right">
                  {u.id !== me.id && <button className="btn ghost" onClick={() => link(u)}>Reset password link</button>}
                  {u.id !== me.id && <button className="icon-btn" onClick={() => remove(u)} aria-label={`Remove ${u.name}`} title="Remove member"><Icon name="trash" /></button>}
                </td>
              </tr>
              {links[u.id] && (
                <tr key={`l${u.id}`}><td colSpan={7}>
                  <div className="reset-link">
                    <input readOnly value={links[u.id]} onFocus={(e) => e.target.select()} aria-label={`Reset link for ${u.name}`} />
                    <button className="btn" onClick={async () => { await navigator.clipboard.writeText(links[u.id]); toast('Link copied'); }}>Copy</button>
                  </div>
                  <p className="muted small">Send this to {u.name}. It works once and expires in 2 hours.</p>
                </td></tr>
              )}
            </>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** The switch that limits projects by department, with what still needs a department before it is turned on. */
function DepartmentLimit({ data, save }: { data: Data; save: (p: Partial<Settings>) => void }) {
  const on = data.settings.limitByDepartment;
  const people = data.users.filter((u) => u.role !== 'admin' && !u.department);
  const some = (names: string[]) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''}`;
  return (
    <div className="admin-card dept-limit">
      <div className="row between gap">
        <div>
          <h3>Limit projects by department</h3>
          <p className="muted small">{on ? 'On. People' : 'Off, so everyone can open every project. When on, people'} open only their department&apos;s projects, plus any they own or have work in. Admins open everything. A project&apos;s department is set on its Overview tab.</p>
        </div>
        <label className="switch"><input type="checkbox" checked={on} onChange={(e) => save({ limitByDepartment: e.target.checked })} aria-label="Limit projects by department" /><span /></label>
      </div>
      {!data.settings.departments.length && <p className="small">Your department list is empty. Add departments in <a href="/admin?tab=lists">Dropdown lists</a> first.</p>}
      {people.length > 0 && <p className="small">{people.length} {people.length === 1 ? 'person has' : 'people have'} no department: {some(people.map((u) => u.name))}. {on ? 'They see' : 'They would see'} only projects they own or have work in.</p>}
      {data.unplaced.length > 0 && <p className="small">{data.unplaced.length} {data.unplaced.length === 1 ? 'project has' : 'projects have'} no department: {some(data.unplaced.map((b) => b.name))}. Only {data.unplaced.length === 1 ? 'its' : 'their'} owner, people with work in {data.unplaced.length === 1 ? 'it' : 'them'} and admins {on ? 'see' : 'would see'} {data.unplaced.length === 1 ? 'it' : 'them'}.</p>}
    </div>
  );
}

function Access({ data, save }: { data: Data; save: (p: Partial<Settings>) => void }) {
  const s = data.settings;
  const [domains, setDomains] = useState(s.allowedDomains.join(', '));
  return (
    <section className="admin-cards">
      <div className="admin-card">
        <div className="row between">
          <div><h3>Allow new sign-ups</h3><p className="muted small">When off, only existing members can sign in.</p></div>
          <label className="switch"><input type="checkbox" checked={s.allowSignup && !data.signupEnvLocked} disabled={data.signupEnvLocked} onChange={(e) => save({ allowSignup: e.target.checked })} aria-label="Allow new sign-ups" /><span /></label>
        </div>
        {data.signupEnvLocked && <p className="small overdue">Sign-ups are turned off by the ALLOW_SIGNUP=false setting on the server.</p>}
      </div>
      <div className="admin-card">
        <h3>Allowed email domains</h3>
        <p className="muted small">Only these email domains can sign up. Leave empty to allow any email.</p>
        <div className="row gap">
          <input className="grow" placeholder="example.com, partner.org" value={domains} onChange={(e) => setDomains(e.target.value)} aria-label="Allowed email domains" />
          <button className="btn primary" onClick={() => save({ allowedDomains: domains.split(/[,\s]+/).filter(Boolean) })}>Save</button>
        </div>
      </div>
      <div className="admin-card">
        <h3>Role for new members</h3>
        <p className="muted small">The role people get when they sign up. You can change anyone&apos;s role under Members.</p>
        <select value={s.defaultRole} onChange={(e) => save({ defaultRole: e.target.value as Settings['defaultRole'] })} aria-label="Default role">
          <option value="member">Member: can edit</option><option value="viewer">Viewer: view only</option>
        </select>
      </div>
      <div className="admin-card">
        <h3>Emails</h3>
        <p className="muted small">
          {data.mail ? 'Emails are on: password resets and notification emails can be sent.' : 'Emails are off, so people can\'t reset passwords themselves and no notification emails go out. Admins can still make reset links under Members. To turn emails on, set AZURE_COMMUNICATION_CONNECTION_STRING (or RESEND_API_KEY) and EMAIL_FROM on the server.'}
        </p>
        <label className="small">Notification emails for people who haven&apos;t chosen
          <select value={s.emailDefault} onChange={(e) => save({ emailDefault: e.target.value as Settings['emailDefault'] })} aria-label="Default notification emails">
            {EMAIL_PREFS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
        <p className="muted small">Each person can change their own choice from their name at the bottom left.</p>
        <EmailLog />
      </div>
    </section>
  );
}

type TrashRow = { id: number; kind: 'department' | 'project' | 'phase' | 'tasks'; name: string; detail: string; deleted_by_name: string; deleted_at: string; expires_at: string };
const KIND_NAME: Record<TrashRow['kind'], string> = { department: 'Department', project: 'Project', phase: 'Phase', tasks: 'Tasks' };

/** Deleted departments, projects, phases and tasks, restorable for 30 days. */
function Trash({ onRestored }: { onRestored: () => Promise<void> }) {
  const [rows, setRows] = useState<TrashRow[] | null>(null);
  const load = useCallback(async () => { setRows(await attempt(api<TrashRow[]>('/admin/trash')) ?? []); }, []);
  useEffect(() => { load(); }, [load]);
  const restore = async (t: TrashRow) => {
    const r = await attempt(api<{ kind: string; board_id: number | null }>(`/admin/trash/${t.id}`, 'POST'));
    if (r) { toast(`Restored "${t.name}"`); await load(); await onRestored(); }
  };
  if (!rows) return <div className="spinner" />;
  return (
    <section>
      <div className="row between admin-head"><h2>Trash</h2></div>
      <p className="muted small">Deleted departments, projects, phases and tasks stay here for 30 days, then are removed for good. Restoring puts them back with their tasks, updates, handoffs and scores.</p>
      {!rows.length ? <p className="muted">The trash is empty.</p> : (
        <table className="admin-table">
          <thead><tr><th>What</th><th>Deleted by</th><th>When</th><th>Removed for good</th><th /></tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td><strong>{t.name}</strong><div className="muted small">{KIND_NAME[t.kind]}{t.detail ? ` · ${t.detail}` : ''}</div></td>
                <td>{t.deleted_by_name || '—'}</td>
                <td>{relTime(t.deleted_at)}</td>
                <td>{new Date(t.expires_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</td>
                <td className="right"><button className="btn" onClick={() => restore(t)}>Restore</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

type AuditRow = { id: number; user_name: string; action: string; detail: string; created_at: string };

/** Who deleted, restored or changed what: the latest 300 entries. */
function AuditLog() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  useEffect(() => { attempt(api<AuditRow[]>('/admin/audit')).then((r) => setRows(r ?? [])); }, []);
  if (!rows) return <div className="spinner" />;
  return (
    <section>
      <div className="row between admin-head"><h2>Activity log</h2></div>
      <p className="muted small">Deletes, restores, column removals, role changes and removed people. Entries stay even after what they describe is gone.</p>
      {!rows.length ? <p className="muted">Nothing logged yet.</p> : (
        <table className="admin-table">
          <thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td title={new Date(r.created_at).toLocaleString()}>{relTime(r.created_at)}</td>
                <td>{r.user_name || '—'}</td>
                <td>{r.action[0].toUpperCase() + r.action.slice(1)} {r.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Workspaces({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const rename = async (w: AdminWorkspace) => {
    const name = await askDepartment(`Rename ${w.name}`, data.settings.departments, data.workspaces.map((x) => x.name), 'Save');
    if (name && await attempt(api(`/workspaces/${w.id}`, 'PATCH', { name }))) reload();
  };
  const remove = async (w: AdminWorkspace) => {
    if (await askConfirm({ title: 'Delete department', message: `Delete department "${w.name}" with its ${w.boards} ${w.boards === 1 ? 'project' : 'projects'} and ${w.items} ${w.items === 1 ? 'task' : 'tasks'}? It goes to the Trash tab, where you can restore it for 30 days.` }) && await attempt(api(`/workspaces/${w.id}`, 'DELETE'))) reload();
  };
  const add = async () => {
    const name = await askDepartment('New department', data.settings.departments, data.workspaces.map((x) => x.name));
    if (name && await attempt(api('/workspaces', 'POST', { name }))) reload();
  };
  return (
    <section>
      <div className="row between admin-head"><h2>{data.workspaces.length} {data.workspaces.length === 1 ? 'department' : 'departments'}</h2><button className="btn primary" onClick={add}><Icon name="plus" />New department</button></div>
      <p className="muted small">These are the departments in the sidebar, each holding its projects. New ones come from the Departments list in <a href="/admin?tab=lists">Dropdown lists</a>.</p>
      <table className="admin-table">
        <thead><tr><th>Department</th><th>Projects</th><th>Tasks</th><th /></tr></thead>
        <tbody>
          {data.workspaces.map((w) => (
            <tr key={w.id}>
              <td><span className="row gap"><span className="ws-mark" style={{ background: w.color }}>{w.name[0]?.toUpperCase()}</span><strong>{w.name}</strong></span></td>
              <td>{w.boards}</td><td>{w.items}</td>
              <td className="right"><button className="btn ghost" onClick={() => rename(w)}>Rename</button><button className="icon-btn" onClick={() => remove(w)} aria-label={`Delete ${w.name}`}><Icon name="trash" /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Loads one board and opens its automation builder, for adding rules from Admin. */
function BoardRules({ boardId, onClose }: { boardId: number; onClose: () => void }) {
  const b = useBoard(boardId);
  return b.data ? <AutomationsDialog b={b} onClose={onClose} /> : null;
}

function Rules({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const { userById, workspaces } = useApp();
  const boards = workspaces.flatMap((w) => w.boards.map((b) => ({ ...b, workspace: w.name })));
  const [pick, setPick] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const toggle = async (a: AdminAutomation) => { if (await attempt(api(`/automations/${a.id}`, 'PATCH', { enabled: !a.enabled }))) reload(); };
  const remove = async (a: AdminAutomation) => { if (await askConfirm({ title: 'Delete automation', message: 'Delete this automation?' }) && await attempt(api(`/automations/${a.id}`, 'DELETE'))) reload(); };
  return (
    <section>
      <div className="row between admin-head"><h2>{data.automations.length} automation rules</h2></div>
      <p className="muted small">Every automation on every project. Only admins can see, add or change them. Pick a project to add a rule to it.</p>
      <form className="row gap role-add" onSubmit={(e) => { e.preventDefault(); if (pick) setOpen(Number(pick)); }}>
        <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Project for the new rule">
          <option value="">Choose a project…</option>
          {boards.map((b) => <option key={b.id} value={b.id}>{b.workspace} · {b.name}</option>)}
        </select>
        <button className="btn primary" disabled={!pick}><Icon name="plus" />Add rule</button>
      </form>
      {open !== null && <BoardRules boardId={open} onClose={() => { setOpen(null); reload(); }} />}
      {!data.automations.length ? <div className="empty-view"><p>No automations yet.</p></div> : (
        <ul className="recipes">
          {data.automations.map((a) => (
            <li key={a.id} className={a.enabled ? '' : 'off'}>
              <Icon name="bolt" />
              <span className="recipe-text">
                {describe(a, { columns: a.columns } as Board, (a.groups ?? []) as Group[], userById)}
                <Link className="muted small block" href={`/boards/${a.board_id}`}>{a.board_name}</Link>
              </span>
              <span className="muted small">{a.runs} runs</span>
              <label className="switch"><input type="checkbox" checked={a.enabled} onChange={() => toggle(a)} aria-label="Enabled" /><span /></label>
              <button className="icon-btn" onClick={() => remove(a)} aria-label="Delete automation"><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function General({ data, save }: { data: Data; save: (p: Partial<Settings>) => void }) {
  const [name, setName] = useState(data.settings.orgName);
  return (
    <section className="admin-cards">
      <div className="admin-card">
        <h3>Organization name</h3>
        <p className="muted small">Shown under the logo in the sidebar.</p>
        <div className="row gap">
          <input className="grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your company" aria-label="Organization name" />
          <button className="btn primary" onClick={() => save({ orgName: name })}>Save</button>
        </div>
      </div>
      <TimeZoneCard value={data.settings.timeZone} save={(timeZone) => save({ timeZone })} />
      <DemoCard />
    </section>
  );
}

function TimeZoneCard({ value, save }: { value: string; save: (tz: string) => void }) {
  const zones = useMemo(() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return [] as string[]; } }, []);
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <div className="admin-card">
      <h3>Time zone</h3>
      <p className="muted small">Decides when a new day starts, so tasks turn overdue at midnight here rather than midnight UTC. Also used for weeks, scorecard months and daily alerts.</p>
      <select value={value} aria-label="Company time zone" onChange={(e) => save(e.target.value)}>
        <option value="">UTC (not set)</option>
        {here && !zones.includes(here) && <option value={here}>{here}</option>}
        {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}{z === here ? ' (this computer)' : ''}</option>)}
      </select>
    </div>
  );
}

function DemoCard() {
  const { reload, workspaces } = useApp();
  const [busy, setBusy] = useState(false);
  const has = workspaces.some((w) => w.name === 'Demo company');
  const run = async (method: 'POST' | 'DELETE') => {
    if (method === 'DELETE' && !await askConfirm({ title: 'Remove demo data', message: 'Remove the Demo company department and its 10 demo people? Your own projects are not touched.', action: 'Remove' })) return;
    setBusy(true);
    const ok = await attempt(api('/admin/demo', method));
    setBusy(false);
    if (ok) { await reload(); toast(method === 'POST' ? 'Demo company loaded. Open Company view to see it.' : 'Demo data removed'); }
  };
  return (
    <div className="admin-card">
      <h3>Demo company</h3>
      <p className="muted small">Fills PlanAscend with a realistic made-up company: 5 projects, 10 people in 6 departments with weekly hours, 12 locations in 4 regions, success measures, handoffs, a rollout grid, monthly scores and a quarterly review. Demo people can't sign in. Loading again replaces the earlier demo.</p>
      <div className="row gap">
        <button className="btn primary" disabled={busy} onClick={() => run('POST')}>{has ? 'Reload demo data' : 'Load demo data'}</button>
        {has && <button className="btn danger" disabled={busy} onClick={() => run('DELETE')}>Remove demo data</button>}
      </div>
    </div>
  );
}

/** Pages turned off for everyone, admins included, for example while a pilot runs. */
function PagesOff({ data, save }: { data: Data; save: (p: Partial<Settings>) => void }) {
  const off = data.settings.pagesOff ?? [];
  return (
    <section className="pages-off">
      <h2>Pages for everyone</h2>
      <p className="muted small">Untick a page to turn it off for everyone, admins included, for example during a pilot. It leaves the sidebar, and its link says it is turned off.</p>
      <div className="row gap wrap">
        {FEATURES.filter((f) => f.id !== 'everyone').map((f) => (
          <label key={f.id} className="row gap-s">
            <input type="checkbox" aria-label={`Show ${f.name}`} checked={!off.includes(f.id)}
              onChange={(e) => save({ pagesOff: e.target.checked ? off.filter((x) => x !== f.id) : [...off, f.id] })} />{f.name}
          </label>
        ))}
      </div>
    </section>
  );
}

/** Named roles: whether their people can edit, and which company-wide pages they can open. */
function Roles({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const [name, setName] = useState('');
  // Shown at once, saved one change at a time in order, and reloaded from the server only once
  // every queued change has saved, so a reload never undoes a newer tick.
  const [roles, setRoles] = useState<CustomRole[]>(data.roles);
  const latest = useRef(roles);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  useEffect(() => { if (!pending.current) { latest.current = data.roles; setRoles(data.roles); } }, [data.roles]);
  const patch = (id: number, change: (r: CustomRole) => Partial<CustomRole>) => {
    const r = latest.current.find((x) => x.id === id);
    if (!r) return;
    const p = change(r);
    latest.current = latest.current.map((x) => (x.id === id ? { ...x, ...p } : x));
    setRoles(latest.current);
    pending.current += 1;
    queue.current = queue.current.then(async () => {
      const ok = await attempt(api(`/admin/roles/${id}`, 'PATCH', p));
      pending.current -= 1;
      if (ok && !pending.current) toast('Role saved');
      if (!pending.current) await reload();
    });
  };
  const add = async () => {
    if (!name.trim()) return;
    if (await attempt(api('/admin/roles', 'POST', { name: name.trim() }))) { setName(''); await reload(); toast('Role added. Untick what it should not see.'); }
  };
  const remove = async (r: CustomRole) => {
    if (!await askConfirm({ title: 'Delete role', message: `Delete "${r.name}"? Its ${r.people ?? 0} ${r.people === 1 ? 'person keeps' : 'people keep'} their edit level and get every feature back.`, action: 'Delete', danger: true })) return;
    if (await attempt(api(`/admin/roles/${r.id}`, 'DELETE'))) await reload();
  };
  return (
    <section>
      <h2>Roles &amp; features</h2>
      <p className="muted small">Make a role, tick the pages it can open, then give it to people under Members. Everyone can always use My tasks and the projects they work on. Admins see everything. Admin, Member and Viewer without a role of yours see every page.</p>
      <div className="table-scroll">
        <table className="admin-table roles-table">
          <thead><tr><th>Role</th><th>Can edit?</th>{FEATURES.map((f) => <th key={f.id} className="center">{f.name}</th>)}<th className="right">People</th><th /></tr></thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <td><InlineText value={r.name} onSave={(v) => patch(r.id, () => ({ name: v }))} /></td>
                <td>
                  <select value={r.base} aria-label={`Edit level for ${r.name}`} onChange={(e) => { const base = e.target.value as CustomRole['base']; patch(r.id, () => ({ base })); }}>
                    <option value="member">Can edit</option><option value="viewer">View only</option>
                  </select>
                </td>
                {FEATURES.map((f) => (
                  <td key={f.id} className="center">
                    <input type="checkbox" aria-label={`${r.name} can open ${f.name}`} checked={r.features.includes(f.id)}
                      onChange={(e) => { const on = e.target.checked; patch(r.id, (cur) => ({ features: on ? [...cur.features.filter((x) => x !== f.id), f.id] : cur.features.filter((x) => x !== f.id) })); }} />
                  </td>
                ))}
                <td className="right">{r.people ?? 0}</td>
                <td className="right"><button className="icon-btn" aria-label={`Delete ${r.name}`} title="Delete role" onClick={() => remove(r)}><Icon name="trash" /></button></td>
              </tr>
            ))}
            {!roles.length && <tr><td colSpan={FEATURES.length + 4} className="muted">No roles yet. Add one below, for example Clinic manager or Regional lead.</td></tr>}
          </tbody>
        </table>
      </div>
      <form className="row gap role-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Clinic manager" aria-label="New role name" />
        <button className="btn primary" disabled={!name.trim()}><Icon name="plus" />Add role</button>
      </form>
    </section>
  );
}

const VISIBILITY: { id: HandoffAccess['visibility']; label: string; help: string }[] = [
  { id: 'involved', label: 'Only the departments involved', help: 'People see handoffs they or their department send or receive. Admins see all of them.' },
  { id: 'admins', label: 'Admins only', help: 'The Handoffs page is hidden from everyone else. People still get their own confirmation tasks on My tasks.' },
  { id: 'everyone', label: 'Everyone', help: 'Every member and viewer sees every handoff.' },
];

/** Who sees handoffs, which teams may hand work to which, and the timing rules. */
function HandoffSettings({ data, save }: { data: Data; save: (p: Partial<Settings>) => void }) {
  const a = data.settings.handoffAccess;
  const teams = data.settings.departments;
  const [routes, setRoutes] = useState<HandoffRoute[]>(a.routes);
  const [draft, setDraft] = useState<HandoffRoute>({ from: '', to: '', both: true });
  useEffect(() => setRoutes(a.routes), [a.routes]);
  const dirty = JSON.stringify(routes) !== JSON.stringify(a.routes);
  const r = data.settings.rules;
  return (
    <section className="admin-cards">
      <div className="admin-card">
        <h3>Who can see handoffs</h3>
        <p className="muted small">The person asked to confirm always gets the task on My tasks, whatever you pick here.</p>
        <div className="radio-list">
          {VISIBILITY.map((v) => (
            <label key={v.id} className={a.visibility === v.id ? 'on' : ''}>
              <input type="radio" name="ho-vis" checked={a.visibility === v.id} onChange={() => save({ handoffAccess: { ...a, visibility: v.id } })} />
              <span><strong>{v.label}</strong><span className="muted small block">{v.help}</span></span>
            </label>
          ))}
        </div>
      </div>

      <div className="admin-card">
        <h3>Which departments hand work to which</h3>
        <label className="row gap-s"><input type="checkbox" checked={a.restrict} onChange={(e) => save({ handoffAccess: { ...a, restrict: e.target.checked } })} />
          Only allow handoffs along these routes</label>
        <p className="muted small">{a.restrict
          ? 'A task can only be handed to a team on a route from the sender’s team. “Both ways” lets either team send work to the other, and the receiving team can always send it back as not right.'
          : 'Off: any team can hand work to any other team. Add routes now and switch this on when you are ready.'}</p>
        {!teams.length && <p className="muted small">Add your teams first in <a href="/admin?tab=lists">Dropdown lists → Departments</a>.</p>}
        <ul className="route-list">
          {routes.map((rt, i) => (
            <li key={`${rt.from}>${rt.to}`}>
              <strong>{rt.from}</strong>
              <button className={`route-dir ${rt.both ? 'both' : ''}`} title="Switch between one way and both ways" aria-label={`${rt.from} to ${rt.to}: ${rt.both ? 'both ways' : 'one way'}`}
                onClick={() => setRoutes(routes.map((x, j) => (j === i ? { ...x, both: !x.both } : x)))}>{rt.both ? '⇄ both ways' : '→ one way'}</button>
              <strong>{rt.to}</strong>
              <button className="link-btn danger-text push" onClick={() => setRoutes(routes.filter((_, j) => j !== i))}>Remove</button>
            </li>
          ))}
          {!routes.length && <li className="muted small">No routes yet.</li>}
        </ul>
        <div className="row gap route-add">
          <select aria-label="From team" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })}>
            <option value="">From team</option>{teams.map((t) => <option key={t}>{t}</option>)}
          </select>
          <select aria-label="Direction" value={draft.both ? 'both' : 'one'} onChange={(e) => setDraft({ ...draft, both: e.target.value === 'both' })}>
            <option value="both">⇄ both ways</option><option value="one">→ one way</option>
          </select>
          <select aria-label="To team" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })}>
            <option value="">To team</option>{teams.filter((t) => t !== draft.from).map((t) => <option key={t}>{t}</option>)}
          </select>
          <button className="btn" disabled={!draft.from || !draft.to || routes.some((x) => x.from === draft.from && x.to === draft.to)}
            onClick={() => { setRoutes([...routes, draft]); setDraft({ from: '', to: '', both: true }); }}>Add route</button>
        </div>
        <div className="row gap"><span className="grow" />
          {dirty && <button className="btn" onClick={() => setRoutes(a.routes)}>Undo</button>}
          <button className="btn primary" disabled={!dirty} onClick={() => save({ handoffAccess: { ...a, routes } })}>Save routes</button></div>
      </div>

      <div className="admin-card">
        <h3>Timing</h3>
        <label className="row gap-s"><input type="checkbox" checked={r.handoffTasks} onChange={(e) => save({ rules: { ...r, handoffTasks: e.target.checked } })} />Create a confirmation task for the receiving person</label>
        <label className="row gap-s">They have
          <input type="number" min={1} max={60} className="num-input" key={`c${r.confirmDays}`} defaultValue={r.confirmDays} aria-label="Days to confirm" onBlur={(e) => Number(e.target.value) !== r.confirmDays && save({ rules: { ...r, confirmDays: Number(e.target.value) } })} />
          days to confirm, and after
          <input type="number" min={1} max={60} className="num-input" key={`s${r.stuckDays}`} defaultValue={r.stuckDays} aria-label="Days until stuck" onBlur={(e) => Number(e.target.value) !== r.stuckDays && save({ rules: { ...r, stuckDays: Number(e.target.value) } })} />
          days waiting it shows as stuck.</label>
      </div>
    </section>
  );
}

function Lists({ data, save, rename }: { data: Data; save: (p: Partial<Settings>) => void; rename: (kind: 'clinic' | 'region', from: string, to: string) => void }) {
  return (
    <section className="admin-cards">
      <p className="muted small">Every choice list people pick from across PlanAscend. Changes apply right away.</p>
      {SHOW_GOALS && <ListCard title="Company goals" hint="Every project names the goal it serves. The CEO / COO report groups projects by these goals."
        items={data.settings.goals} placeholder="e.g. Patient experience" onSave={(goals) => save({ goals })} />}
      <ListCard title="Departments" hint="The departments that run projects and take handoffs."
        items={data.settings.departments} placeholder="e.g. Operations" onSave={(departments) => save({ departments })} />
      <LocationsCard items={data.settings.locations} onSave={(locations) => save({ locations })} onRename={rename}
        users={data.users} managers={data.settings.regionManagers ?? {}} onManagers={(regionManagers) => save({ regionManagers })} />
      <LabelsCard title="Status options for new projects" hint="New projects start with these. Mark which ones mean done; and which mean stuck. Existing projects keep their own, which you can edit from a column's menu."
        items={data.settings.statusLabels} withDone onSave={(statusLabels) => save({ statusLabels })} />
      <LabelsCard title="Priority options for new columns" hint="Used when someone adds a Priority column."
        items={data.settings.priorityLabels} onSave={(priorityLabels) => save({ priorityLabels })} />
    </section>
  );
}

function LabelsCard({ title, hint, items, withDone, onSave }: { title: string; hint: string; items: Label[]; withDone?: boolean; onSave: (v: Label[]) => void }) {
  const [rows, setRows] = useState<Label[]>(items);
  useEffect(() => setRows(items), [items]);
  const set = (i: number, patch: Partial<Label>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const dirty = JSON.stringify(rows) !== JSON.stringify(items);
  return (
    <div className="admin-card">
      <h3>{title}</h3>
      <p className="muted small">{hint}</p>
      <ul className="label-rows">
        {rows.map((l, i) => (
          <li key={l.id}>
            <input type="color" value={l.color} onChange={(e) => set(i, { color: e.target.value })} aria-label={`Color for ${l.label || 'option'}`} />
            <input className="grow" value={l.label} onChange={(e) => set(i, { label: e.target.value })} aria-label={`${title} option ${i + 1}`} />
            {withDone && <label className="row gap-s small"><input type="checkbox" checked={!!l.done} onChange={(e) => set(i, { done: e.target.checked || undefined })} />Means done</label>}
            {withDone && <label className="row gap-s small"><input type="checkbox" checked={isBlockedLabel(l)} onChange={(e) => set(i, { blocked: e.target.checked })} />Means stuck</label>}
            <button className="icon-btn" aria-label={`Remove ${l.label}`} disabled={rows.length <= 1} onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</button>
          </li>
        ))}
      </ul>
      <div className="row gap">
        <button className="btn" onClick={() => setRows([...rows, { id: `n_${Date.now().toString(36)}`, label: 'New option', color: '#9aa5b1' }])}>Add option</button>
        <span className="grow" />
        {dirty && <button className="btn" onClick={() => setRows(items)}>Undo</button>}
        <button className="btn primary" disabled={!dirty} onClick={() => onSave(rows)}>Save</button>
      </div>
    </div>
  );
}

function LocationsCard({ items, onSave, onRename, users, managers, onManagers }: {
  items: Location[]; onSave: (v: Location[]) => void; onRename: (kind: 'clinic' | 'region', from: string, to: string) => void;
  users: AdminUser[]; managers: Record<string, number>; onManagers: (v: Record<string, number>) => void;
}) {
  const people = [...users].sort((a, b) => a.name.localeCompare(b.name));
  const setManager = (r: string, id: string) => {
    const { [r]: _old, ...rest } = managers;
    onManagers(id ? { ...rest, [r]: Number(id) } : rest);
  };
  const setLead = (l: Location, id: string) => onSave(items.map((x) => (x.name === l.name ? { ...x, lead_id: id ? Number(id) : null } : x)));
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');
  const add = () => {
    const n = name.trim();
    if (!n || items.some((l) => l.name === n)) return;
    onSave([...items, { name: n, region: region.trim() }]);
    setName('');
  };
  // Paste many at once, one clinic per line: "Clinic, Region" (or two cells copied from Excel).
  // A clinic already in the list keeps its place and takes the pasted region.
  const [paste, setPaste] = useState('');
  const pasted = paste.split(/\r?\n/).map((line) => {
    const [n = '', ...rest] = line.includes('\t') ? line.split('\t') : line.split(',');
    return { name: n.trim(), region: rest.join(',').trim() };
  }).filter((l) => l.name);
  const addPasted = () => {
    const next = [...items];
    for (const l of pasted) {
      const i = next.findIndex((x) => x.name === l.name);
      if (i < 0) next.push(l); else if (l.region) next[i] = { ...next[i], region: l.region };
    }
    onSave(next);
    setPaste('');
  };
  const regionNames = [...new Set(items.map((l) => l.region).filter(Boolean))];
  const regions = [...new Set(items.map((l) => l.region || 'Other'))];
  const move = async (l: Location, to: string) => {
    let target = to;
    if (to === '__new') {
      const r = await askText({ title: 'New region', label: 'Region name', action: 'Move' });
      if (!r?.trim()) return;
      target = r.trim();
    }
    onSave(items.map((x) => (x.name === l.name ? { ...x, region: target } : x)));
  };
  const remove = async (l: Location) => {
    if (await askConfirm({ title: 'Remove clinic', message: `Remove ${l.name}? Projects stop showing it, and its rollout checks and scores are no longer shown.`, action: 'Remove' })) {
      onSave(items.filter((x) => x.name !== l.name));
    }
  };
  return (
    <div className="admin-card span-all">
      <h3>Clinics</h3>
      <p className="muted small">Your clinics, the regions they belong to, and who runs each. A region's manager gets its clinic tasks in My tasks; a clinic lead can mark them done when a task says so. Projects reach the whole company, whole regions or picked clinics, and company-wide and region-wide projects update by themselves when you add, move or remove a clinic here. Click a name to rename it everywhere.</p>
      <p className="small muted">{items.length} {items.length === 1 ? 'location' : 'locations'} in {regions.length} {regions.length === 1 ? 'region' : 'regions'}</p>
      {regions.map((r) => (
        <div key={r} className="loc-region">
          <div className="row between loc-region-head">
            <p className="small"><strong>{r === 'Other' && !regionNames.includes('Other') ? 'No region' : <InlineText value={r} onSave={(v) => v.trim() && v.trim() !== r && onRename('region', r, v.trim())} />}</strong></p>
            {!(r === 'Other' && !regionNames.includes('Other')) && (
              <label className="small row gap-s"><span className="muted">Regional manager</span>
                <select value={managers[r] ?? ''} aria-label={`Regional manager for ${r}`} onChange={(e) => setManager(r, e.target.value)}>
                  <option value="">Not set</option>
                  {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </label>
            )}
          </div>
          <table className="admin-table loc-table">
            <tbody>
              {items.filter((l) => (l.region || 'Other') === r).map((l) => (
                <tr key={l.name}>
                  <td><InlineText value={l.name} onSave={(v) => v.trim() && v.trim() !== l.name && onRename('clinic', l.name, v.trim())} /></td>
                  <td className="right">
                    <select value={l.lead_id ?? ''} aria-label={`Clinic lead for ${l.name}`} onChange={(e) => setLead(l, e.target.value)}>
                      <option value="">No clinic lead</option>
                      {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </td>
                  <td className="right">
                    <select value={l.region} aria-label={`Region for ${l.name}`} onChange={(e) => move(l, e.target.value)}>
                      <option value="">No region</option>
                      {regionNames.map((x) => <option key={x} value={x}>{x}</option>)}
                      <option value="__new">+ New region…</option>
                    </select>
                  </td>
                  <td className="right"><button className="icon-btn" aria-label={`Remove ${l.name}`} onClick={() => remove(l)}><Icon name="trash" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <form className="row gap" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Berea clinic" aria-label="New location name" />
        <input list="loc-regions" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Region, e.g. Cleveland" aria-label="New clinic region" />
        <datalist id="loc-regions">{regionNames.map((r) => <option key={r} value={r} />)}</datalist>
        <button className="btn">Add</button>
      </form>
      <details className="loc-paste">
        <summary className="small">Paste a list of clinics</summary>
        <p className="muted small">One clinic per line, with its region after a comma, for example <code>Berea, Cleveland</code>. Two columns copied from Excel work too.</p>
        <textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Clinics to paste" placeholder={'Berea, Cleveland\nAkron, Akron'} />
        <button className="btn" disabled={!pasted.length} onClick={addPasted}>Add {pasted.length || ''} {pasted.length === 1 ? 'clinic' : 'clinics'}</button>
      </details>
    </div>
  );
}

function ListCard({ title, hint, items, placeholder, onSave }: { title: string; hint: string; items: string[]; placeholder: string; onSave: (v: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const add = () => { const v = draft.trim(); if (v && !items.includes(v)) onSave([...items, v]); setDraft(''); };
  return (
    <div className="admin-card">
      <h3>{title}</h3>
      <p className="muted small">{hint}</p>
      {items.length > 0 && (
        <ul className="chip-list">
          {items.map((g) => <li key={g}>{g}<button className="icon-btn" aria-label={`Remove ${g}`} onClick={() => onSave(items.filter((x) => x !== g))}>✕</button></li>)}
        </ul>
      )}
      <form className="row gap" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="grow" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} aria-label={`New ${title.toLowerCase()}`} />
        <button className="btn">Add</button>
      </form>
    </div>
  );
}

type EmailLogRow = { id: number; email: string; name: string | null; kind: string; subject: string; status: string; detail: string; created_at: string };

/** The latest emails sent or tried, so admins can see who got what and whether it went out. */
function EmailLog() {
  const [rows, setRows] = useState<EmailLogRow[] | null>(null);
  const load = async () => { const r = await attempt(api<EmailLogRow[]>('/admin/email-log')); if (r) setRows(r); };
  if (!rows) return <button type="button" className="btn" onClick={load}>Show email log</button>;
  return (
    <div className="email-log">
      <div className="row gap"><strong className="small">Email log</strong><span className="muted small">latest {rows.length}</span>
        <button type="button" className="btn" onClick={load}>Refresh</button><button type="button" className="btn" onClick={() => setRows(null)}>Hide</button></div>
      {rows.length === 0 ? <p className="muted small">No emails sent yet.</p> : (
        <table className="admin-table" aria-label="Email log">
          <thead><tr><th>When</th><th>To</th><th>Type</th><th>Subject</th><th>Result</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="nowrap">{new Date(r.created_at).toLocaleString()}</td>
                <td>{r.name ? <>{r.name}<span className="muted small block">{r.email}</span></> : r.email}</td>
                <td>{r.kind}</td>
                <td>{r.subject}</td>
                <td>{r.status === 'sent' ? 'Sent' : <span className="form-error" title={r.detail}>Failed{r.detail ? `: ${r.detail}` : ''}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
