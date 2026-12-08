'use client';
import { askConfirm, askText } from './dialogs';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { Automation, Board, Group, Role, Settings, User } from '@/lib/types';
import { api, attempt, toast } from './api';
import { Avatar } from './cells';
import { Icon } from './Icon';
import { useApp } from './Shell';
import { describe } from './board/Automations';
import { relTime } from './util';

type AdminUser = User & { created_at: string; last_sign_in: string | null };
type AdminWorkspace = { id: number; name: string; color: string; boards: number; items: number };
type AdminAutomation = Automation & { board_name: string; columns: Board['columns']; groups: Pick<Group, 'id' | 'title'>[] | null };
type Data = { settings: Settings; users: AdminUser[]; workspaces: AdminWorkspace[]; automations: AdminAutomation[]; mail: boolean; signupEnvLocked: boolean };

const TABS = [
  { id: 'members', name: 'Members', icon: 'person' },
  { id: 'access', name: 'Sign-up & access', icon: 'user' },
  { id: 'workspaces', name: 'Workspaces', icon: 'folder' },
  { id: 'automations', name: 'Automation rules', icon: 'bolt' },
  { id: 'general', name: 'General', icon: 'dashboard' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const ROLE_HELP: Record<Role, string> = {
  admin: 'Everything, plus this Admin page',
  member: 'Create and edit boards, items and dashboards',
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
    if (s) { setData({ ...data, settings: s }); toast('Settings saved'); reload(); }
  };

  return (
    <div className="page-pad admin">
      <h1>Admin</h1>
      <p className="muted">Manage people, access rules, workspaces and automation rules for this site.</p>
      <div className="tabs">
        {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => setTab(t.id)}><Icon name={t.icon} size={15} />{t.name}</button>)}
      </div>
      <div className="admin-body">
        {tab === 'members' && <Members data={data} reload={load} />}
        {tab === 'access' && <Access data={data} save={saveSettings} />}
        {tab === 'workspaces' && <Workspaces data={data} reload={async () => { await load(); await reload(); }} />}
        {tab === 'automations' && <Rules data={data} reload={load} />}
        {tab === 'general' && <General data={data} save={saveSettings} />}
      </div>
    </div>
  );
}

function Members({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const { user: me, reload: reloadApp } = useApp();
  const [links, setLinks] = useState<Record<number, string>>({});
  const [q, setQ] = useState('');
  const setRole = async (u: AdminUser, role: Role) => { if (await attempt(api(`/admin/users/${u.id}`, 'PATCH', { role }))) { await reload(); reloadApp(); toast(`${u.name} is now ${role === 'admin' ? 'an admin' : `a ${role}`}`); } };
  const remove = async (u: AdminUser) => {
    if (!await askConfirm({ title: 'Remove member', message: `Remove ${u.name}? They'll lose access and be unassigned from every item. This can't be undone.`, action: 'Remove' })) return;
    if (await attempt(api(`/admin/users/${u.id}`, 'DELETE'))) { await reload(); reloadApp(); }
  };
  const link = async (u: AdminUser) => {
    const r = await attempt(api<{ url: string }>('/auth/reset-link', 'POST', { user_id: u.id }));
    if (r) setLinks({ ...links, [u.id]: r.url });
  };
  const list = data.users.filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section>
      <div className="row between admin-head">
        <h2>{data.users.length} members</h2>
        <div className="search"><Icon name="search" size={15} /><input placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      <p className="muted small">People join by signing up at <code>/signup</code>, subject to the rules under Sign-up &amp; access. {Object.entries(ROLE_HELP).map(([r, h]) => <span key={r}><strong>{r}</strong>: {h}. </span>)}</p>
      <table className="admin-table">
        <thead><tr><th>Person</th><th>Role</th><th>Joined</th><th>Last sign-in</th><th /></tr></thead>
        <tbody>
          {list.map((u) => (
            <>
              <tr key={u.id}>
                <td><span className="row gap"><Avatar user={u} size={30} /><span><strong>{u.name}</strong>{u.id === me.id && <span className="muted small"> (you)</span>}<span className="muted small block">{u.email}</span></span></span></td>
                <td>
                  <select value={u.role} onChange={(e) => setRole(u, e.target.value as Role)} aria-label={`Role for ${u.name}`}>
                    <option value="admin">Admin</option><option value="member">Member</option><option value="viewer">Viewer</option>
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
                <tr key={`l${u.id}`}><td colSpan={5}>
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
        <h3>Password emails</h3>
        <p className="muted small">
          {data.mail ? 'Forgot-password emails are on.' : 'Forgot-password emails are off, so people can\'t reset passwords themselves. Admins can still make reset links under Members. To turn emails on, set RESEND_API_KEY and EMAIL_FROM on the server.'}
        </p>
      </div>
    </section>
  );
}

function Workspaces({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const rename = async (w: AdminWorkspace) => {
    const name = await askText({ title: 'Rename workspace', label: 'Workspace name', value: w.name, action: 'Save' });
    if (name?.trim() && await attempt(api(`/workspaces/${w.id}`, 'PATCH', { name }))) reload();
  };
  const remove = async (w: AdminWorkspace) => {
    if (await askConfirm({ title: 'Delete workspace', message: `Delete workspace "${w.name}" with its ${w.boards} boards and ${w.items} items? This can't be undone.` }) && await attempt(api(`/workspaces/${w.id}`, 'DELETE'))) reload();
  };
  const add = async () => {
    const name = await askText({ title: 'New workspace', label: 'Workspace name', value: 'New workspace' });
    if (name?.trim() && await attempt(api('/workspaces', 'POST', { name }))) reload();
  };
  return (
    <section>
      <div className="row between admin-head"><h2>{data.workspaces.length} workspaces</h2><button className="btn primary" onClick={add}><Icon name="plus" />New workspace</button></div>
      <table className="admin-table">
        <thead><tr><th>Workspace</th><th>Boards</th><th>Items</th><th /></tr></thead>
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

function Rules({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const { userById } = useApp();
  const toggle = async (a: AdminAutomation) => { if (await attempt(api(`/automations/${a.id}`, 'PATCH', { enabled: !a.enabled }))) reload(); };
  const remove = async (a: AdminAutomation) => { if (await askConfirm({ title: 'Delete automation', message: 'Delete this automation?' }) && await attempt(api(`/automations/${a.id}`, 'DELETE'))) reload(); };
  return (
    <section>
      <div className="row between admin-head"><h2>{data.automations.length} automation rules</h2></div>
      <p className="muted small">Every automation on every board. To add one, open a board and click Automate.</p>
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
      <ListCard title="Company goals" hint="Every project names the goal it serves. The Company view groups projects by these goals."
        items={data.settings.goals} placeholder="e.g. Patient experience" onSave={(goals) => save({ goals })} />
      <ListCard title="Departments" hint="The teams that run projects and take handoffs."
        items={data.settings.departments} placeholder="e.g. Operations" onSave={(departments) => save({ departments })} />
    </section>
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
