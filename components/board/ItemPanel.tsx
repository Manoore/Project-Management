'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Activity, Update } from '@/lib/types';
import { api, attempt } from '../api';
import { Icon } from '../Icon';
import { Avatar, Cell, InlineText } from '../cells';
import { useApp } from '../Shell';
import { relTime } from '../util';
import type { BoardApi } from './useBoard';

export function ItemPanel({ b, itemId, onClose }: { b: BoardApi; itemId: number; onClose: () => void }) {
  const data = b.data!;
  const item = data.items.find((i) => i.id === itemId)!;
  const { userById } = useApp();
  const [tab, setTab] = useState<'updates' | 'info' | 'activity'>('updates');
  const [updates, setUpdates] = useState<Update[] | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);

  const load = useCallback(async () => {
    const r = await attempt(api<{ updates: Update[]; activity: Activity[] }>(`/items/${itemId}`));
    if (r) { setUpdates(r.updates); setActivity(r.activity); }
  }, [itemId]);
  useEffect(() => { setUpdates(null); load(); }, [load]);
  // Refresh the activity log when the item changes.
  useEffect(() => { if (tab === 'activity') load(); }, [tab, item.updated_at, load]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.popover')) onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const post = async () => {
    if (!draft.trim()) return;
    setPosting(true);
    const u = await attempt(api<Update>(`/items/${itemId}/updates`, 'POST', { body: draft }));
    setPosting(false);
    if (u) {
      setUpdates((x) => [u, ...(x ?? [])]); setDraft('');
      b.replaceItem({ ...item, update_count: (item.update_count ?? 0) + 1 });
    }
  };
  const group = data.groups.find((g) => g.id === item.group_id);

  return (
    <>
      <div className="panel-backdrop" onClick={onClose} />
      <aside className="item-panel" aria-label="Item details">
        <header>
          <div className="row between">
            <span className="crumb" style={{ color: group?.color }}>{data.board.name} / {group?.title}</span>
            <button className="icon-btn" onClick={onClose} aria-label="Close panel"><Icon name="x" /></button>
          </div>
          <h2><InlineText value={item.name} onSave={(name) => b.updateItem(item.id, { name })} /></h2>
          <div className="tabs">
            {(['updates', 'info', 'activity'] as const).map((t) => (
              <button key={t} className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)}>
                {t === 'updates' ? `Updates${updates?.length ? ` (${updates.length})` : ''}` : t === 'info' ? 'Details' : 'Activity log'}
              </button>
            ))}
          </div>
        </header>
        <div className="panel-body">
          {tab === 'updates' && (
            <>
              <div className="composer">
                <textarea placeholder="Write an update. Everyone assigned to this item is notified." value={draft} onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) post(); }} rows={3} />
                <div className="row between"><span className="muted small">Ctrl + Enter to post</span><button className="btn primary" disabled={!draft.trim() || posting} onClick={post}>Update</button></div>
              </div>
              {updates === null ? <div className="spinner" /> : !updates.length ? (
                <div className="empty-note"><Icon name="chat" size={28} /><p>No updates yet. Share progress, questions or files links here.</p></div>
              ) : updates.map((u) => {
                const au = u.user_id ? userById.get(u.user_id) : undefined;
                return (
                  <article key={u.id} className="update">
                    <header><Avatar user={au} size={30} /><strong>{au?.name ?? 'Former member'}</strong><span className="muted small">{relTime(u.created_at)}</span></header>
                    <p>{u.body}</p>
                  </article>
                );
              })}
            </>
          )}
          {tab === 'info' && (
            <div className="info-grid">
              <span className="info-label">Group</span>
              <select value={item.group_id} onChange={(e) => b.updateItem(item.id, { group_id: Number(e.target.value) })}>
                {data.groups.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
              </select>
              {data.board.columns.map((c) => (
                <div key={c.id} className="info-pair">
                  <span className="info-label">{c.title}</span>
                  <span className={`info-cell t-${c.type}`}>
                    <Cell col={c} value={item.values[c.id] ?? null} onChange={(v) => b.updateItem(item.id, { values: { [c.id]: v } })} />
                  </span>
                </div>
              ))}
              <span className="info-label">Created</span><span className="muted">{new Date(item.created_at).toLocaleString()}</span>
              <button className="btn danger" onClick={() => { if (window.confirm(`Delete "${item.name}"?`)) { onClose(); b.deleteItems([item.id]); } }}><Icon name="trash" />Delete item</button>
            </div>
          )}
          {tab === 'activity' && (
            <ul className="activity">
              {activity.map((a) => {
                const au = a.user_id ? userById.get(a.user_id) : undefined;
                return <li key={a.id}><Avatar user={au} size={22} /><span>{a.text}</span><span className="muted small">{relTime(a.created_at)}</span></li>;
              })}
              {!activity.length && <p className="muted">No activity yet.</p>}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}
