'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { startOfWeek, weekPlan, type ListedTask, type WeekCard } from '@/lib/task-list';
import { MyTasksSwitch } from './AllMyTasks';
import { api } from './api';
import { Icon } from './Icon';
import { addDays, parseDate, shortDate, todayStr } from './util';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** A person's own tasks one week at a time, past or coming. The week is in the address, so opening a task and going back returns to it. */
export function MyCalendar() {
  const router = useRouter();
  const today = todayStr();
  const asked = useSearchParams().get('week') ?? '';
  const valid = /^[1-9]\d{3}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked));
  const picked = valid ? asked : today;
  const [tasks, setTasks] = useState<ListedTask[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<{ tasks: ListedTask[] }>('/my-tasks').then((r) => setTasks(r.tasks), (e) => setError(e.message)); }, []);

  const monday = startOfWeek(picked), current = startOfWeek(today);
  const away = Math.round((parseDate(monday).getTime() - parseDate(current).getTime()) / (7 * 86400000));
  const name = away === 0 ? 'This week' : away === 1 ? 'Next week' : away === -1 ? 'Last week' : away > 0 ? `In ${away} weeks` : `${-away} weeks ago`;
  const go = (day: string) => router.replace(startOfWeek(day) === current ? '/?view=calendar' : `/?view=calendar&week=${day}`, { scroll: false });
  const plan = tasks && weekPlan(tasks, monday, today);
  const all = plan?.days.flatMap((d) => d.cards) ?? [];
  const done = all.filter((c) => c.task.done).length;

  return (
    <div className="page-pad my-work">
      <div className="row gap teams-head"><h1>My calendar</h1><MyTasksSwitch view="calendar" /></div>
      <p className="muted">Your tasks and subtasks on the day they are due, one week at a time.</p>
      <div className="wk-bar">
        <button className="icon-btn" onClick={() => go(addDays(monday, -7))} aria-label="Previous week" title="Previous week"><Icon name="chevron" className="flip" /></button>
        <button className="icon-btn" onClick={() => go(addDays(monday, 7))} aria-label="Next week" title="Next week"><Icon name="chevron" /></button>
        <h2 aria-live="polite">{name} <span className="muted small">{shortDate(monday)} to {shortDate(addDays(monday, 6))}</span></h2>
        {away !== 0 && <button className="btn" onClick={() => go(today)}>This week</button>}
        <label>Go to <input type="date" value={picked} onChange={(e) => { if (e.target.value && Number(e.target.value.slice(0, 4)) >= 1000) go(e.target.value); }} /></label>
        {plan && <span className="muted small push" role="status">{all.length ? `${all.length} ${all.length === 1 ? 'task' : 'tasks'}, ${done} done` : `Nothing due ${away === 0 ? 'this' : 'that'} week`}</span>}
      </div>
      {error ? <p className="form-error">{error}</p> : !plan ? <div className="spinner" /> : (
        <>
          {plan.overdue.length > 0 && (
            <section className="wk-late" aria-label="Overdue from earlier weeks">
              <h3 className="overdue">Overdue from earlier weeks ({plan.overdue.length})</h3>
              <ul>{plan.overdue.map((c) => <Card key={c.task.key} c={c} showDue />)}</ul>
            </section>
          )}
          <div className="wk">
            {plan.days.map(({ day, cards }, i) => (
              <section key={day} className={`wk-day ${day === today ? 'today' : ''}`} aria-label={`${DAYS[i]} ${shortDate(day)}`}>
                <h3><span>{DAYS[i]} {shortDate(day)}</span>{day === today && <span>Today</span>}</h3>
                <ul>{cards.map((c) => <Card key={c.task.key} c={c} />)}</ul>
              </section>
            ))}
          </div>
          {plan.undated > 0 && <p className="muted small">{plan.undated} open {plan.undated === 1 ? 'task has' : 'tasks have'} no due date, so {plan.undated === 1 ? 'it is' : 'they are'} not on the calendar. See {plan.undated === 1 ? 'it' : 'them'} in <Link href="/?view=all">All my tasks</Link>.</p>}
        </>
      )}
    </div>
  );
}

function Card({ c: { task: t, places }, showDue }: { c: WeekCard; showDue?: boolean }) {
  return (
    <li>
      <Link href={`/boards/${t.board_id}?item=${t.id}`} className={`wk-card ${t.done ? 'done' : ''}`} style={{ borderLeftColor: t.status_color }}>
        <strong>{t.name}</strong>
        {t.parent && <span className="muted small">Subtask of {t.parent}</span>}
        <span className="muted small">{t.board_name}{places.length ? ` · ${places.length === 1 ? places[0] : `${places.length} clinics`}` : ''}</span>
        <span className={`small ${t.overdue ? 'overdue' : 'muted'}`}>{t.status}{t.overdue ? showDue && t.due ? ` · due ${shortDate(t.due)}` : ' · overdue' : ''}</span>
      </Link>
    </li>
  );
}
