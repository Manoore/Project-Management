'use client';
import { useEffect, useState } from 'react';
import type { Automation, AutomationAction, AutomationTrigger, Board, Group, User } from '@/lib/types';
import { Modal } from '../Popover';
import { Icon } from '../Icon';
import { useApp } from '../Shell';
import type { BoardApi } from './useBoard';

export function describe(a: { trigger: AutomationTrigger; action: AutomationAction }, board: Board, groups: Group[], users: Map<number, User>) {
  const col = (id?: string) => board.columns.find((c) => c.id === id);
  const label = (cid?: string, lid?: string) => col(cid)?.labels?.find((l) => l.id === lid)?.label;
  const t = a.trigger, x = a.action;
  const when = t.type === 'item_created' ? 'When an item is created'
    : t.type === 'status_change' ? `When ${col(t.columnId)?.title ?? 'a column'} changes${t.labelId ? ` to ${label(t.columnId, t.labelId) ?? '?'}` : ''}`
    : `When someone is assigned in ${col(t.columnId)?.title ?? 'a column'}`;
  const then = x.type === 'set_status' ? `set ${col(x.columnId)?.title ?? '?'} to ${label(x.columnId, x.labelId) ?? '?'}`
    : x.type === 'move_to_group' ? `move the item to ${groups.find((g) => g.id === x.groupId)?.title ?? 'a deleted group'}`
    : x.type === 'notify' ? `notify ${x.userId ? users.get(x.userId)?.name ?? 'someone' : `the people in ${col(x.columnId)?.title ?? '?'}`}`
    : x.type === 'assign_person' ? `assign ${users.get(x.userId ?? 0)?.name ?? 'someone'} in ${col(x.columnId)?.title ?? '?'}`
    : `set ${col(x.columnId)?.title ?? '?'} to today`;
  return `${when}, ${then}`;
}

export function AutomationsDialog({ b, onClose }: { b: BoardApi; onClose: () => void }) {
  const data = b.data!;
  const { users, userById } = useApp();
  const [building, setBuilding] = useState(!data.automations.length);
  // Refresh run counts, which change on the server as items are edited.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { b.load(); }, []);
  return (
    <Modal title="Automations" onClose={onClose} wide>
      <p className="muted">Automations run on this board whenever an item matches the trigger. Each recipe runs once per change.</p>
      {data.automations.length > 0 && (
        <ul className="recipes">
          {data.automations.map((a: Automation) => (
            <li key={a.id} className={a.enabled ? '' : 'off'}>
              <Icon name="bolt" />
              <span className="recipe-text">{describe(a, data.board, data.groups, userById)}</span>
              <span className="muted small">{a.runs} {a.runs === 1 ? 'run' : 'runs'}</span>
              <label className="switch"><input type="checkbox" checked={a.enabled} onChange={(e) => b.toggleAutomation(a.id, e.target.checked)} aria-label="Enabled" /><span /></label>
              <button className="icon-btn" onClick={() => b.deleteAutomation(a.id)} aria-label="Delete automation"><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
      {building ? <Builder b={b} users={users} onDone={() => setBuilding(false)} /> : (
        <button className="btn primary" onClick={() => setBuilding(true)}><Icon name="plus" />Create automation</button>
      )}
    </Modal>
  );
}

function Builder({ b, users, onDone }: { b: BoardApi; users: User[]; onDone: () => void }) {
  const { board, groups } = b.data!;
  const statusCols = board.columns.filter((c) => c.type === 'status' || c.type === 'priority');
  const personCols = board.columns.filter((c) => c.type === 'person');
  const dateCols = board.columns.filter((c) => c.type === 'date');
  const [trigger, setTrigger] = useState<AutomationTrigger>(statusCols[0] ? { type: 'status_change', columnId: statusCols[0].id, labelId: statusCols[0].labels?.find((l) => l.done)?.id } : { type: 'item_created' });
  const [action, setAction] = useState<AutomationAction>(groups.at(-1) ? { type: 'move_to_group', groupId: groups.at(-1)!.id } : { type: 'notify' });
  const [saving, setSaving] = useState(false);

  const tCol = board.columns.find((c) => c.id === trigger.columnId);
  const aCol = board.columns.find((c) => c.id === action.columnId);

  const setTType = (type: AutomationTrigger['type']) => {
    if (type === 'item_created') setTrigger({ type });
    if (type === 'status_change') setTrigger({ type, columnId: statusCols[0]?.id });
    if (type === 'person_assigned') setTrigger({ type, columnId: personCols[0]?.id });
  };
  const setAType = (type: AutomationAction['type']) => {
    if (type === 'set_status') setAction({ type, columnId: statusCols[0]?.id, labelId: statusCols[0]?.labels?.[0]?.id });
    if (type === 'move_to_group') setAction({ type, groupId: groups[0]?.id });
    if (type === 'notify') setAction({ type, columnId: personCols[0]?.id, message: '' });
    if (type === 'assign_person') setAction({ type, columnId: personCols[0]?.id, userId: users[0]?.id });
    if (type === 'set_date_today') setAction({ type, columnId: dateCols[0]?.id });
  };
  const valid = (trigger.type === 'item_created' || !!trigger.columnId)
    && (action.type === 'move_to_group' ? !!action.groupId : action.type === 'notify' ? !!(action.userId || action.columnId) : !!action.columnId)
    && (action.type !== 'set_status' || !!action.labelId) && (action.type !== 'assign_person' || !!action.userId);

  const save = async () => {
    setSaving(true);
    const a = await b.addAutomation(trigger, action);
    setSaving(false);
    if (a) onDone();
  };

  return (
    <div className="builder">
      <div className="sentence">
        <span>When</span>
        <select value={trigger.type} onChange={(e) => setTType(e.target.value as AutomationTrigger['type'])} aria-label="Trigger">
          <option value="item_created">an item is created</option>
          {statusCols.length > 0 && <option value="status_change">a status changes</option>}
          {personCols.length > 0 && <option value="person_assigned">a person is assigned</option>}
        </select>
        {trigger.type === 'status_change' && (
          <>
            <select value={trigger.columnId} onChange={(e) => setTrigger({ ...trigger, columnId: e.target.value, labelId: undefined })} aria-label="Trigger column">
              {statusCols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            <span>to</span>
            <select value={trigger.labelId ?? ''} onChange={(e) => setTrigger({ ...trigger, labelId: e.target.value || undefined })} aria-label="Trigger label">
              <option value="">anything</option>
              {tCol?.labels?.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </>
        )}
        {trigger.type === 'person_assigned' && (
          <select value={trigger.columnId} onChange={(e) => setTrigger({ ...trigger, columnId: e.target.value })} aria-label="Trigger column">
            {personCols.map((c) => <option key={c.id} value={c.id}>in {c.title}</option>)}
          </select>
        )}
      </div>
      <div className="sentence">
        <span>then</span>
        <select value={action.type} onChange={(e) => setAType(e.target.value as AutomationAction['type'])} aria-label="Action">
          <option value="move_to_group">move item to group</option>
          {statusCols.length > 0 && <option value="set_status">set a status</option>}
          <option value="notify">notify someone</option>
          {personCols.length > 0 && <option value="assign_person">assign a person</option>}
          {dateCols.length > 0 && <option value="set_date_today">set a date to today</option>}
        </select>
        {action.type === 'move_to_group' && (
          <select value={action.groupId} onChange={(e) => setAction({ ...action, groupId: Number(e.target.value) })} aria-label="Group">
            {groups.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        )}
        {action.type === 'set_status' && (
          <>
            <select value={action.columnId} onChange={(e) => { const c = statusCols.find((x) => x.id === e.target.value); setAction({ ...action, columnId: e.target.value, labelId: c?.labels?.[0]?.id }); }} aria-label="Column">
              {statusCols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            <span>to</span>
            <select value={action.labelId} onChange={(e) => setAction({ ...action, labelId: e.target.value })} aria-label="Label">
              {aCol?.labels?.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </>
        )}
        {action.type === 'notify' && (
          <>
            <select value={action.userId ? `u${action.userId}` : `c${action.columnId ?? ''}`} aria-label="Recipient"
              onChange={(e) => { const v = e.target.value; setAction(v.startsWith('u') ? { ...action, userId: Number(v.slice(1)), columnId: undefined } : { ...action, userId: undefined, columnId: v.slice(1) }); }}>
              {personCols.map((c) => <option key={c.id} value={`c${c.id}`}>the people in {c.title}</option>)}
              {users.map((u) => <option key={u.id} value={`u${u.id}`}>{u.name}</option>)}
            </select>
            <input placeholder="Message" value={action.message ?? ''} onChange={(e) => setAction({ ...action, message: e.target.value })} aria-label="Message" />
          </>
        )}
        {action.type === 'assign_person' && (
          <>
            <select value={action.userId} onChange={(e) => setAction({ ...action, userId: Number(e.target.value) })} aria-label="Person">
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <span>in</span>
            <select value={action.columnId} onChange={(e) => setAction({ ...action, columnId: e.target.value })} aria-label="Column">
              {personCols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </>
        )}
        {action.type === 'set_date_today' && (
          <select value={action.columnId} onChange={(e) => setAction({ ...action, columnId: e.target.value })} aria-label="Column">
            {dateCols.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        )}
      </div>
      <div className="row gap">
        <button className="btn primary" disabled={!valid || saving} onClick={save}>Add automation</button>
        <button className="btn ghost" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}
