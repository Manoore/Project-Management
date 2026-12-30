'use client';
import { askConfirm, askText, DialogHost } from './dialogs';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { EmailPref, Favorites, HandoffAccess, Label, Location, Notification, User, Workspace } from '@/lib/types';
import { canOpenHandoffs } from '@/lib/handoff-access';
import { hasFeature } from '@/lib/features';
import { askDepartment } from './departments';
import { api, attempt } from './api';
import { Icon, Logo } from './Icon';
import { Popover } from './Popover';
import { Avatar } from './cells';
import { relTime } from './util';
import { ChangePasswordDialog, ClaimAdminDialog, EmailPrefDialog } from './AccountDialogs';
import { setCompanyTimeZone } from '@/lib/health';
import { NewProjectDialog } from './NewProjectDialog';

const FAVORITE_LIST = { board: 'boards', workspace: 'workspaces' } as const;

interface AppState {
  user: User; users: User[]; userById: Map<number, User>; workspaces: Workspace[]; favorites: Favorites; unread: number; orgName: string; goals: string[]; departments: string[]; locations: Location[]; regionManagers?: Record<string, number>; statusLabels: Label[]; priorityLabels: Label[]; handoffAccess: HandoffAccess; adminSetup?: boolean; emailDefault?: EmailPref; mail?: boolean;
  reload: () => Promise<void>;
  /** Stars or unstars a project or department for the signed-in person. */
  setFavorite: (kind: keyof typeof FAVORITE_LIST, id: number, on: boolean) => Promise<void>;
}
const AppCtx = createContext<AppState | null>(null);
export function useApp() {
  const v = useContext(AppCtx);
  if (!v) throw new Error('useApp outside Shell');
  return v;
}

type Me = { user: User; users: User[]; workspaces: Workspace[]; favorites: Favorites; unread: number; orgName: string; goals: string[]; departments: string[]; locations: Location[]; regionManagers?: Record<string, number>; statusLabels: Label[]; priorityLabels: Label[]; handoffAccess: HandoffAccess; timeZone: string; adminSetup?: boolean; emailDefault?: EmailPref; mail?: boolean };

export function Shell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      const m = await api<Me>('/me');
      // Due dates and overdue counts worked out in the browser use the company's day too.
      setCompanyTimeZone(m.timeZone);
      setMe(m); setError('');
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { const t = setInterval(reload, 60000); return () => clearInterval(t); }, [reload]);

  const setFavorite = useCallback(async (kind: keyof typeof FAVORITE_LIST, id: number, on: boolean) => {
    const list = FAVORITE_LIST[kind];
    setMe((m) => m && ({ ...m, favorites: { ...m.favorites, [list]: [...m.favorites[list].filter((x) => x !== id), ...(on ? [id] : [])] } }));
    if (!await attempt(api('/me', 'PATCH', { favorite: { kind, id, on } }))) await reload();
  }, [reload]);

  const value = useMemo<AppState | null>(() => me && ({
    ...me, userById: new Map(me.users.map((u) => [u.id, u])), reload, setFavorite,
  }), [me, reload, setFavorite]);

  if (!value) {
    return <div className="center-screen">{error ? <p>{error} <button className="btn" onClick={reload}>Retry</button></p> : <div className="spinner" />}</div>;
  }
  return (
    <AppCtx.Provider value={value}>
      <div className="app">
        <Sidebar />
        <main className="main">{children}</main>
      </div>
      <Toasts />
      <DialogHost />
    </AppCtx.Provider>
  );
}

/** The star that adds a project or department to the person's favorites, or takes it off. */
export function FavoriteStar({ kind, id, name, className = '' }: { kind: keyof typeof FAVORITE_LIST; id: number; name: string; className?: string }) {
  const { favorites, setFavorite } = useApp();
  const on = favorites[FAVORITE_LIST[kind]].includes(id);
  const label = on ? `Remove ${name} from favorites` : `Add ${name} to favorites`;
  return <button type="button" className={`icon-btn fav-star ${on ? 'on' : ''} ${className}`} aria-label={label} aria-pressed={on} title={on ? 'Remove from favorites' : 'Add to favorites'}
    onClick={() => setFavorite(kind, id, !on)}><Icon name="star" size={15} /></button>;
}

function Sidebar() {
  const { user, users, workspaces, favorites, departments, unread, reload, orgName, handoffAccess, adminSetup } = useApp();
  const [dialog, setDialog] = useState<'password' | 'admin' | 'email' | null>(null);
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [openFav, setOpenFav] = useState<Record<number, boolean>>({});
  const [bellEl, setBellEl] = useState<HTMLElement | null>(null);
  const [addEl, setAddEl] = useState<{ el: HTMLElement; ws: number } | null>(null);
  const [userEl, setUserEl] = useState<HTMLElement | null>(null);
  const [filter, setFilter] = useState('');
  // The workspace to start a new project in; null when the dialog is closed.
  const [newIn, setNewIn] = useState<number | 'any' | null>(null);
  const currentWs = workspaces.find((w) => w.boards.some((b) => path === `/boards/${b.id}`))?.id;

  const addDepartment = async () => {
    const name = await askDepartment('New department', departments, workspaces.map((w) => w.name));
    if (name) { await attempt(api('/workspaces', 'POST', { name })); await reload(); }
  };
  const create = async (kind: 'board' | 'dashboard', ws?: number) => {
    const label = kind === 'board' ? 'Project name' : 'Dashboard name';
    const title = kind === 'board' ? 'New project' : 'New dashboard';
    const name = await askText({ title, label, value: title });
    if (!name) return;
    const r = await attempt(api<{ id: number }>(kind === 'board' ? '/boards' : '/dashboards', 'POST', { workspace_id: ws, name }));
    await reload();
    if (r) router.push(`/${kind}s/${r.id}`);
  };

  const removeWorkspace = async (w: Workspace) => {
    if (!await askConfirm({ title: 'Delete department', message: `Delete department "${w.name}" with all of its projects and dashboards? It goes to the trash, where an admin can restore it for 30 days.` })) return;
    await attempt(api(`/workspaces/${w.id}`, 'DELETE'));
    await reload();
    router.push('/');
  };

  // Starred things this person can still open: departments first, then projects, each in the order they were starred.
  const favDepartments = favorites.workspaces.flatMap((id) => workspaces.find((w) => w.id === id) ?? []);
  const allBoards = workspaces.flatMap((w) => w.boards);
  const favBoards = favorites.boards.flatMap((id) => allBoards.find((b) => b.id === id) ?? []);
  const boardLink = (b: { id: number; name: string }) => (
    <div key={b.id} className="ws-item">
      <Link href={`/boards/${b.id}`} className={path === `/boards/${b.id}` ? 'active' : ''}><Icon name="board" size={15} />{b.name}</Link>
      <FavoriteStar kind="board" id={b.id} name={b.name} />
    </div>
  );

  const f = filter.trim().toLowerCase();
  return (
    <aside className="sidebar">
      <div className="brand"><Logo /><span>PlanAscend{orgName && <span className="org-name">{orgName}</span>}</span></div>
      {user.role !== 'viewer' && <button className="btn primary new-project" onClick={() => setNewIn(currentWs ?? 'any')}><Icon name="plus" />New project</button>}
      <nav className="side-nav">
        <Link href="/projects" className={path === '/projects' ? 'active' : ''}><Icon name="board" />My projects</Link>
        <Link href="/" className={path === '/' ? 'active' : ''}><Icon name="week" />My tasks</Link>
        {/* For anyone with people reporting to them, and admins, who can also see the whole company. */}
        {(user.role === 'admin' || users.some((u) => u.manager_id === user.id && u.id !== user.id)) && <Link href="/team" className={path === '/team' ? 'active' : ''}><Icon name="team" />My team</Link>}
        {hasFeature(user, 'company') && <Link href="/company" className={path === '/company' ? 'active' : ''}><Icon name="target" />Company view</Link>}
        {hasFeature(user, 'teams') && <Link href="/teams" className={path === '/teams' ? 'active' : ''}><Icon name="person" />Workload</Link>}
        {canOpenHandoffs(user, handoffAccess) && hasFeature(user, 'handoffs') && <Link href="/handoffs" className={path === '/handoffs' ? 'active' : ''}><Icon name="handoff" />Handoffs</Link>}
        {hasFeature(user, 'scorecards') && <Link href="/scorecards" className={path === '/scorecards' ? 'active' : ''}><Icon name="check" />Scorecards</Link>}
        {/* The CEO / COO report is hidden until it is redesigned; /report still works by its address. */}
        {hasFeature(user, 'ideas') && <Link href="/ideas" className={path === '/ideas' ? 'active' : ''}><Icon name="bolt" />Ideas</Link>}
        {hasFeature(user, 'dashboards') && <Link href="/dashboards" className={path === '/dashboards' ? 'active' : ''}><Icon name="dashboard" />Dashboards</Link>}
        {user.role === 'admin' && <Link href="/admin" className={path === '/admin' ? 'active' : ''}><Icon name="filter" />Admin</Link>}
        <Link href="/help" className={path === '/help' ? 'active' : ''}><Icon name="chat" />Help &amp; questions</Link>
        <button onClick={(e) => setBellEl(bellEl ? null : e.currentTarget)} className="side-link">
          <Icon name="bell" />Notifications{unread > 0 && <span className="badge">{unread}</span>}
        </button>
      </nav>
      {bellEl && <Popover anchor={bellEl} onClose={() => setBellEl(null)} width={360}><Inbox onDone={() => setBellEl(null)} /></Popover>}
      <div className="side-section">
        <section className="favorites" aria-label="Favorites">
          <div className="side-head"><span>Favorites</span></div>
          {favDepartments.map((w) => (
            <div key={w.id}>
              <div className="ws-row">
                <button className="ws-toggle" aria-expanded={!!openFav[w.id]} onClick={() => setOpenFav({ ...openFav, [w.id]: !openFav[w.id] })}>
                  <span className="ws-mark" aria-hidden="true" style={{ background: w.color }}>{w.name[0]?.toUpperCase()}</span>
                  <span className="fav-name">{w.name}</span>
                  <Icon name={openFav[w.id] ? 'down' : 'chevron'} size={14} />
                </button>
                <FavoriteStar kind="workspace" id={w.id} name={w.name} />
              </div>
              {openFav[w.id] && <div className="fav-items nested">{w.boards.map(boardLink)}{!w.boards.length && <p className="muted small pad">No projects yet</p>}</div>}
            </div>
          ))}
          {favBoards.length > 0 && <div className="fav-items">{favBoards.map(boardLink)}</div>}
          {!favDepartments.length && !favBoards.length && <p className="muted small fav-hint">Click the star next to a project or department to keep it here.</p>}
        </section>
        <div className="side-head"><span>Departments</span><button className="icon-btn" title="Add department" onClick={() => addDepartment()}><Icon name="plus" /></button></div>
        <div className="side-search"><Icon name="search" size={14} /><input placeholder="Find a project" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
        {workspaces.map((w) => {
          const boards = w.boards.filter((b) => !f || b.name.toLowerCase().includes(f));
          const dashes = hasFeature(user, 'dashboards') ? w.dashboards.filter((d) => !f || d.name.toLowerCase().includes(f)) : [];
          const isOpen = open[w.id] !== false || !!f;
          return (
            <div key={w.id} className="ws">
              <div className="ws-row">
                <button className="ws-toggle" onClick={() => setOpen({ ...open, [w.id]: !isOpen })}>
                  <span className="ws-mark" aria-hidden="true" style={{ background: w.color }}>{w.name[0]?.toUpperCase()}</span>
                  <span className="ws-name">{w.name}</span>
                  <Icon name={isOpen ? 'down' : 'chevron'} size={14} />
                </button>
                <FavoriteStar kind="workspace" id={w.id} name={w.name} />
                <button className="icon-btn" title="Add to department" onClick={(e) => setAddEl({ el: e.currentTarget, ws: w.id })}><Icon name="plus" /></button>
              </div>
              {isOpen && (
                <div className="ws-items">
                  {boards.map(boardLink)}
                  {dashes.map((d) => (
                    <Link key={`d${d.id}`} href={`/dashboards/${d.id}`} className={path === `/dashboards/${d.id}` ? 'active' : ''}><Icon name="dashboard" size={15} />{d.name}</Link>
                  ))}
                  {!boards.length && !dashes.length && <p className="muted small pad">Nothing here yet</p>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {addEl && (
        <Popover anchor={addEl.el} onClose={() => setAddEl(null)} width={200}>
          <div className="menu">
            <button onClick={() => { setAddEl(null); setNewIn(addEl.ws); }}><Icon name="board" />New project</button>
            {hasFeature(user, 'dashboards') && <button onClick={() => { setAddEl(null); create('dashboard', addEl.ws); }}><Icon name="dashboard" />New dashboard</button>}
            {user.role === 'admin' && <><hr />
            <button className="danger" onClick={() => { const w = workspaces.find((x) => x.id === addEl.ws); setAddEl(null); if (w) removeWorkspace(w); }}><Icon name="trash" />Delete department</button></>}
          </div>
        </Popover>
      )}
      <button className="side-user" onClick={(e) => setUserEl(e.currentTarget)}>
        <Avatar user={user} size={28} /><span>{user.name}</span>
      </button>
      {userEl && (
        <Popover anchor={userEl} onClose={() => setUserEl(null)} width={220}>
          <div className="menu">
            <div className="menu-note">{user.email}</div>
            <button onClick={() => { setUserEl(null); setDialog('password'); }}><Icon name="user" />Change password</button>
            <button onClick={() => { setUserEl(null); setDialog('email'); }}><Icon name="bell" />Email notifications</button>
            {adminSetup && <button onClick={() => { setUserEl(null); setDialog('admin'); }}><Icon name="filter" />Become admin</button>}
            <button onClick={async () => { await api('/auth/signout', 'POST'); window.location.href = '/signin'; }}><Icon name="logout" />Sign out</button>
          </div>
        </Popover>
      )}
      {dialog === 'password' && <ChangePasswordDialog onClose={() => setDialog(null)} />}
      {dialog === 'email' && <EmailPrefDialog onClose={() => setDialog(null)} />}
      {newIn !== null && <NewProjectDialog workspaces={workspaces} defaultWs={newIn === 'any' ? undefined : newIn} onClose={() => setNewIn(null)}
        onCreated={async (id) => { setNewIn(null); await reload(); router.push(`/boards/${id}`); }} />}
      {dialog === 'admin' && <ClaimAdminDialog onClose={() => setDialog(null)} onDone={reload} />}
    </aside>
  );
}

function Inbox({ onDone }: { onDone: () => void }) {
  const { reload } = useApp();
  const [rows, setRows] = useState<Notification[] | null>(null);
  const router = useRouter();
  useEffect(() => { api<Notification[]>('/notifications').then(setRows).catch(() => setRows([])); }, []);
  const readAll = async () => { await attempt(api('/notifications', 'POST', {})); setRows((r) => r?.map((n) => ({ ...n, read: true })) ?? r); reload(); };
  return (
    <div className="inbox">
      <div className="inbox-head"><strong>Notifications</strong><button className="link-btn" onClick={readAll}>Mark all read</button></div>
      {!rows ? <div className="pad"><div className="spinner" /></div> : !rows.length ? <p className="muted pad">You&apos;re all caught up.</p> : (
        <ul>
          {rows.map((n) => (
            <li key={n.id} className={n.read ? '' : 'unread'}>
              <button onClick={async () => {
                await api('/notifications', 'POST', { id: n.id }); reload(); onDone();
                if (n.board_id) router.push(`/boards/${n.board_id}${n.item_id ? `?item=${n.item_id}` : ''}`);
              }}>
                <span>{n.text}</span>
                <span className="muted small">{n.board_name ? `${n.board_name} · ` : ''}{relTime(n.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Toasts() {
  const [items, setItems] = useState<{ id: number; text: string }[]>([]);
  const n = useRef(0);
  useEffect(() => {
    const on = (e: Event) => {
      const id = ++n.current;
      setItems((x) => [...x, { id, text: (e as CustomEvent).detail }]);
      setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4000);
    };
    window.addEventListener('loom-toast', on);
    return () => window.removeEventListener('loom-toast', on);
  }, []);
  return <div className="toasts" role="status">{items.map((t) => <div key={t.id} className="toast">{t.text}</div>)}</div>;
}
