'use client';
import { askConfirm, askText } from '../dialogs';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, attempt } from '../api';
import { Icon } from '../Icon';
import { useApp } from '../Shell';

export function DashboardIndex() {
  const { workspaces, reload, user } = useApp();
  const router = useRouter();
  const all = workspaces.flatMap((w) => w.dashboards.map((d) => ({ ...d, ws: w })));
  const create = async () => {
    const ws = workspaces[0];
    if (!ws) return;
    const name = await askText({ title: 'New dashboard', label: 'Dashboard name', value: 'New dashboard' });
    if (!name?.trim()) return;
    const r = await attempt(api<{ id: number }>('/dashboards', 'POST', { workspace_id: ws.id, name }));
    await reload();
    if (r) router.push(`/dashboards/${r.id}`);
  };
  return (
    <div className="page-pad">
      <div className="row between">
        <h1>Dashboards</h1>
        {user.role !== 'viewer' && <button className="btn primary" onClick={create}><Icon name="plus" />New dashboard</button>}
      </div>
      <p className="muted">Charts and reports across your boards. Every number and chart opens the items behind it.</p>
      {!all.length ? <div className="empty-view"><p>No dashboards yet.</p></div> : (
        <ul className="dash-list">
          {all.map((d) => (
            <li key={d.id}><Link href={`/dashboards/${d.id}`}><strong><Icon name="dashboard" size={15} /> {d.name}</strong><span className="muted small">{d.ws.name}</span></Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
