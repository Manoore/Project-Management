'use client';
import Link from 'next/link';
import { useState } from 'react';
import { NO_STATUS } from '@/lib/assignments';
import type { ListedTask } from '@/lib/task-list';
import { AvatarStack, LabelPill } from './cells';
import { Icon } from './Icon';
import { useApp } from './Shell';
import { shortDate } from './util';

/** A task's subtasks, folded under it: who has each one, where it stands and when it is due. */
export function SubtaskList({ task, subtasks, open: startOpen }: { task: string; subtasks: ListedTask[]; open: boolean }) {
  const { user, userById } = useApp();
  const [open, setOpen] = useState(startOpen);
  const who = (t: ListedTask) => (t.people.length ? t.people.map((id) => (id === user.id ? 'You' : userById.get(id)?.name ?? 'Former member')).join(', ') : 'Nobody yet');
  return (
    <div className="kids">
      <button className="kids-toggle" aria-expanded={open} aria-label={`Subtasks of ${task}`} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'down' : 'chevron'} size={13} />{subtasks.filter((t) => t.done).length} of {subtasks.length} {subtasks.length === 1 ? 'subtask' : 'subtasks'} done
      </button>
      {open && (
        <ul>
          {subtasks.map((t) => (
            <li key={t.id} className={`kid ${t.done ? 'done' : ''}`}>
              <Link href={`/boards/${t.board_id}?item=${t.id}`}>{t.name}</Link>
              <span className={`kid-who ${t.people.length ? '' : 'muted'}`}><AvatarStack ids={t.people} size={20} />{who(t)}</span>
              {t.status === NO_STATUS ? <span className="muted small">{t.status}</span> : <LabelPill label={{ id: '', label: t.status, color: t.status_color }} className="tiny" />}
              <span className={`small ${t.overdue ? 'overdue' : 'muted'}`}>{t.due ? `${shortDate(t.due)}${t.overdue ? ', overdue' : ''}` : 'No date'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
