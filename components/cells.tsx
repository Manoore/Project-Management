'use client';
import { useEffect, useRef, useState } from 'react';
import type { CellValue, Column, Label, Timeline, User } from '@/lib/types';
import { PALETTE } from '@/lib/types';
import { Popover } from './Popover';
import { Icon } from './Icon';
import { diffDays, fmtNumber, initials, labelOf, onColor, shortDate, todayStr } from './util';
import { isBlockedLabel } from '@/lib/health';
import { useApp } from './Shell';

export function Avatar({ user, size = 26 }: { user?: User; size?: number }) {
  if (!user) return <span className="avatar empty" style={{ width: size, height: size }}><Icon name="user" size={size * 0.6} /></span>;
  return (
    <span className="avatar" title={user.name} style={{ width: size, height: size, background: user.color, fontSize: size * 0.4 }}>
      {initials(user.name)}
    </span>
  );
}

export function AvatarStack({ ids, size = 26, max = 3 }: { ids: number[]; size?: number; max?: number }) {
  const { userById } = useApp();
  if (!ids.length) return <Avatar size={size} />;
  const shown = ids.slice(0, max);
  return (
    <span className="avatar-stack">
      {shown.map((id) => <Avatar key={id} user={userById.get(id)} size={size} />)}
      {ids.length > max && <span className="avatar more" style={{ width: size, height: size }}>+{ids.length - max}</span>}
    </span>
  );
}

export function LabelPill({ label, className = '' }: { label?: Label; className?: string }) {
  if (!label) return <span className={`pill empty ${className}`}>&nbsp;</span>;
  return <span className={`pill ${className}`} style={{ background: label.color, color: onColor(label.color) }}>{label.label}</span>;
}

type CellProps = {
  col: Column; value: CellValue; onChange: (v: CellValue) => void;
  onEditColumn?: (c: Column) => void; compact?: boolean;
};

export function Cell(p: CellProps) {
  switch (p.col.type) {
    case 'status': case 'priority': return <StatusCell {...p} />;
    case 'person': return <PersonCell {...p} />;
    case 'date': return <DateCell {...p} />;
    case 'timeline': return <TimelineCell {...p} />;
    case 'numbers': return <NumberCell {...p} />;
    case 'checkbox': return <CheckboxCell {...p} />;
    default: return <TextCell {...p} />;
  }
}

function StatusCell({ col, value, onChange, onEditColumn, compact }: CellProps) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [editing, setEditing] = useState(false);
  const label = labelOf(col, value);
  return (
    <>
      <button className={`cell-status ${compact ? 'compact' : ''}`} style={label ? { background: label.color, color: onColor(label.color) } : undefined}
        onClick={(e) => setEl(e.currentTarget)} aria-label={`${col.title}: ${label?.label ?? 'empty'}`}>
        {label?.label ?? ''}
      </button>
      {el && (
        <Popover anchor={el} onClose={() => { setEl(null); setEditing(false); }} width={editing ? 300 : 220} align="center">
          {editing && onEditColumn ? (
            <LabelEditor col={col} onSave={(c) => { onEditColumn(c); setEditing(false); }} />
          ) : (
            <div className="label-picker">
              {col.labels?.map((l) => (
                <button key={l.id} className="pill pick" style={{ background: l.color, color: onColor(l.color) }}
                  onClick={() => { onChange(l.id); setEl(null); }}>{l.label}</button>
              ))}
              <button className="pill pick empty" onClick={() => { onChange(null); setEl(null); }}>Clear</button>
              {onEditColumn && <button className="link-btn" onClick={() => setEditing(true)}>Edit labels</button>}
            </div>
          )}
        </Popover>
      )}
    </>
  );
}

export function LabelEditor({ col, onSave }: { col: Column; onSave: (c: Column) => void }) {
  const [labels, setLabels] = useState<Label[]>(col.labels ?? []);
  const set = (i: number, patch: Partial<Label>) => setLabels(labels.map((l, j) => (i === j ? { ...l, ...patch } : l)));
  return (
    <div className="label-editor">
      {labels.map((l, i) => (
        <div key={l.id} className="label-row">
          <select value={l.color} onChange={(e) => set(i, { color: e.target.value })} style={{ background: l.color, color: onColor(l.color) }} aria-label="Color">
            {PALETTE.map((c) => <option key={c} value={c} style={{ background: c }}>■</option>)}
          </select>
          <input value={l.label} onChange={(e) => set(i, { label: e.target.value })} />
          {col.type === 'status' && (
            <label className="small" title="Counts as done in progress bars and dashboards">
              <input type="checkbox" checked={!!l.done} onChange={(e) => set(i, { done: e.target.checked })} />done
            </label>
          )}
          {col.type === 'status' && (
            <label className="small" title="Counts as stuck in project health and the Needs attention list">
              <input type="checkbox" checked={isBlockedLabel(l)} onChange={(e) => set(i, { blocked: e.target.checked })} />stuck
            </label>
          )}
          <button className="icon-btn" onClick={() => setLabels(labels.filter((_, j) => j !== i))} aria-label="Remove label"><Icon name="x" size={14} /></button>
        </div>
      ))}
      <div className="row gap">
        <button className="btn ghost" onClick={() => setLabels([...labels, { id: `l_${Math.random().toString(36).slice(2, 8)}`, label: 'New label', color: PALETTE[labels.length % PALETTE.length] }])}>Add label</button>
        <button className="btn primary" onClick={() => onSave({ ...col, labels })}>Save</button>
      </div>
    </div>
  );
}

function PersonCell({ value, onChange }: CellProps) {
  const { users } = useApp();
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [f, setF] = useState('');
  const ids = (value as number[] | null) ?? [];
  const toggle = (id: number) => onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return (
    <>
      <button className="cell-person" onClick={(e) => setEl(e.currentTarget)} aria-label="People"><AvatarStack ids={ids} /></button>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={260} align="center">
          <div className="person-picker">
            <input autoFocus placeholder="Search people" value={f} onChange={(e) => setF(e.target.value)} />
            {users.filter((u) => u.name.toLowerCase().includes(f.toLowerCase())).map((u) => (
              <button key={u.id} className={ids.includes(u.id) ? 'on' : ''} onClick={() => toggle(u.id)}>
                <Avatar user={u} size={24} /><span>{u.name}</span>{ids.includes(u.id) && <Icon name="check" size={14} />}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

function DateCell({ value, onChange }: CellProps) {
  const v = value as string | null;
  const overdue = v && v < todayStr();
  return (
    <label className={`cell-date ${overdue ? 'overdue' : ''}`}>
      <span>{v ? shortDate(v) : ''}</span>
      <input type="date" value={v ?? ''} onChange={(e) => onChange(e.target.value || null)} aria-label="Date" />
    </label>
  );
}

function TimelineCell({ value, onChange }: CellProps) {
  const t = value as Timeline | null;
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [start, setStart] = useState(t?.start ?? todayStr());
  const [end, setEnd] = useState(t?.end ?? todayStr());
  let pct = 0;
  if (t) {
    const total = Math.max(1, diffDays(t.start, t.end));
    pct = Math.max(0, Math.min(100, (diffDays(t.start, todayStr()) / total) * 100));
  }
  return (
    <>
      <button className="cell-timeline" onClick={(e) => { setStart(t?.start ?? todayStr()); setEnd(t?.end ?? todayStr()); setEl(e.currentTarget); }} aria-label="Timeline">
        {t ? (
          <span className="tl-bar"><span className="tl-fill" style={{ width: `${pct}%` }} /><span className="tl-text">{shortDate(t.start)} – {shortDate(t.end)}</span></span>
        ) : <span className="tl-bar empty">–</span>}
      </button>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={250} align="center">
          <div className="form-stack">
            <label>Start<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label>End<input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
            <div className="row gap">
              <button className="btn ghost" onClick={() => { onChange(null); setEl(null); }}>Clear</button>
              <button className="btn primary" disabled={!start || !end} onClick={() => { onChange({ start, end }); setEl(null); }}>Save</button>
            </div>
          </div>
        </Popover>
      )}
    </>
  );
}

function useDraft(value: string, commit: (v: string) => void) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);
  return {
    draft, setDraft, editing, setEditing,
    done: () => { setEditing(false); if (draft !== value) commit(draft); },
    cancel: () => { setEditing(false); setDraft(value); },
  };
}

function TextCell({ value, onChange }: CellProps) {
  const d = useDraft((value as string) ?? '', (v) => onChange(v || null));
  return d.editing ? (
    <input className="cell-input" autoFocus value={d.draft} onChange={(e) => d.setDraft(e.target.value)} onBlur={d.done}
      onKeyDown={(e) => { if (e.key === 'Enter') d.done(); if (e.key === 'Escape') d.cancel(); }} />
  ) : <button className="cell-text" title={(value as string) || undefined} onClick={() => d.setEditing(true)}>{(value as string) || ''}</button>;
}

function NumberCell({ col, value, onChange }: CellProps) {
  const d = useDraft(value === null || value === undefined ? '' : String(value), (v) => onChange(v.trim() === '' ? null : Number(v)));
  return d.editing ? (
    <input className="cell-input num" type="number" autoFocus value={d.draft} onChange={(e) => d.setDraft(e.target.value)} onBlur={d.done}
      onKeyDown={(e) => { if (e.key === 'Enter') d.done(); if (e.key === 'Escape') d.cancel(); }} />
  ) : <button className="cell-text num" onClick={() => d.setEditing(true)}>{typeof value === 'number' ? fmtNumber(value, col.unit) : ''}</button>;
}

function CheckboxCell({ value, onChange }: CellProps) {
  return (
    <label className="cell-check"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} aria-label="Done" /></label>
  );
}

/** Inline editable text, used for board, group and item names. */
export function InlineText({ value, onSave, className = '', placeholder }: { value: string; onSave: (v: string) => void; className?: string; placeholder?: string }) {
  const d = useDraft(value, (v) => { if (v.trim()) onSave(v.trim()); });
  const ref = useRef<HTMLInputElement>(null);
  return d.editing ? (
    <input ref={ref} className={`inline-input ${className}`} autoFocus value={d.draft} placeholder={placeholder}
      onChange={(e) => d.setDraft(e.target.value)} onBlur={d.done}
      onKeyDown={(e) => { if (e.key === 'Enter') d.done(); if (e.key === 'Escape') d.cancel(); }} />
  ) : <span className={`inline-text ${className}`} role="button" tabIndex={0} onClick={() => d.setEditing(true)}
      onKeyDown={(e) => { if (e.key === 'Enter') d.setEditing(true); }}>{value || placeholder}</span>;
}
