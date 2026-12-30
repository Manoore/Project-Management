'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ListedTask } from '@/lib/task-list';
import { api } from './api';
import { TaskTable, useTaskFilter } from './TaskTable';

/** The switch between the three views of My tasks. */
export function MyTasksSwitch({ view }: { view: 'week' | 'calendar' | 'all' }) {
  return (
    <div className="seg push" role="group" aria-label="View">
      <Link href="/" className={view === 'week' ? 'on' : ''} aria-current={view === 'week' ? 'page' : undefined}>This week</Link>
      <Link href="/?view=calendar" className={view === 'calendar' ? 'on' : ''} aria-current={view === 'calendar' ? 'page' : undefined}>Calendar</Link>
      <Link href="/?view=all" className={view === 'all' ? 'on' : ''} aria-current={view === 'all' ? 'page' : undefined}>All my tasks</Link>
    </div>
  );
}

/** Every task and subtask assigned to the person: past, current and future. */
export function AllMyTasks() {
  const [tasks, setTasks] = useState<ListedTask[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useTaskFilter('loomwork.my-tasks-filter');
  useEffect(() => { api<{ tasks: ListedTask[] }>('/my-tasks').then((r) => setTasks(r.tasks), (e) => setError(e.message)); }, []);
  return (
    <div className="page-pad my-work all-tasks">
      <div className="row gap teams-head"><h1>All my tasks</h1><MyTasksSwitch view="all" /></div>
      <p className="muted">Every task and subtask assigned to you in any project, and what others are doing on your tasks.</p>
      {error ? <p className="form-error">{error}</p> : !tasks ? <div className="spinner" />
        : <TaskTable tasks={tasks} filter={filter} onFilter={setFilter} empty="Nothing is assigned to you yet. When someone gives you a task, it shows up here." />}
    </div>
  );
}
