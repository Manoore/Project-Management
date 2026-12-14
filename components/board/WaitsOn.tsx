'use client';
import { itemState } from '@/lib/health';
import type { Item } from '@/lib/types';
import { Icon } from '../Icon';
import type { BoardApi } from './useBoard';

/** Linked steps: the tasks in this project that must be done before this one can start. */
export function WaitsOn({ b, item }: { b: BoardApi; item: Item }) {
  const data = b.data!;
  const deps = item.depends_on ?? [];
  const byId = new Map(data.items.map((i) => [i.id, i]));
  // Tasks that already wait on this one (directly or through others) can't be picked, so steps never loop.
  const after = new Set<number>([item.id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const i of data.items) if (!after.has(i.id) && (i.depends_on ?? []).some((d) => after.has(d))) { after.add(i.id); grew = true; }
  }
  const choices = data.items.filter((i) => !after.has(i.id) && !deps.includes(i.id));
  const set = (next: number[]) => b.updateItem(item.id, { depends_on: next });
  return (
    <div className="info-pair waits-on">
      <span className="info-label">Waits on</span>
      <div>
        {deps.length === 0 && <p className="muted small">Nothing. Link a step that has to be done first.</p>}
        <ul className="dep-list">
          {deps.map((d) => {
            const t = byId.get(d);
            if (!t) return null;
            const done = itemState(data.board.columns, t).done;
            return (
              <li key={d} className={done ? 'done' : ''}>
                <Icon name={done ? 'check' : 'clock'} size={13} /><span>{t.name}</span>
                <span className="muted small">{done ? 'Done' : 'Not done yet'}</span>
                <button className="icon-btn" aria-label={`Stop waiting on ${t.name}`} onClick={() => set(deps.filter((x) => x !== d))}><Icon name="x" size={13} /></button>
              </li>
            );
          })}
        </ul>
        {choices.length > 0 && (
          <select aria-label="Add a step this waits on" value="" onChange={(e) => { if (e.target.value) set([...deps, Number(e.target.value)]); }}>
            <option value="">+ Add a step it waits on…</option>
            {choices.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}

/** How many of a task's linked steps are not done yet. */
export function openSteps(item: Item, items: Item[], columns: Parameters<typeof itemState>[0]) {
  const deps = item.depends_on ?? [];
  if (!deps.length) return 0;
  return items.filter((i) => deps.includes(i.id) && !itemState(columns, i).done).length;
}
