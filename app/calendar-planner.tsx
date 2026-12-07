"use client";

import { useEffect, useRef, useState } from 'react';
import TaskDialog, { api } from './task-dialog';
import { formatWorkMinutes, type WorkItem } from '@/lib/work-items';
import { calendarDays, isDeliveryWork, isFinished, localDay, matchesAttention, monthWindow, overlapsWindow, planningCounts, shiftDay, taskSpan, timelinePosition, type AttentionFilter } from '@/lib/work-planning';
import s from './calendar-planner.module.css';

type Layout = 'month' | 'timeline' | 'agenda';
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
export default function CalendarPlanner() {
  const [tasks, setTasks] = useState<WorkItem[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [month, setMonth] = useState(''), [today, setToday] = useState(''), [layout, setLayout] = useState<Layout>('month');
  const [project, setProject] = useState(''), [owner, setOwner] = useState(''), [search, setSearch] = useState(''), [type, setType] = useState('delivery');
  const [includeDone, setIncludeDone] = useState(false), [attention, setAttention] = useState<AttentionFilter>(''), [taskId, setTaskId] = useState<number | null>(null);
  const request = useRef(0);
  async function load() {
    const token = ++request.current;
    setLoading(true); setError('');
    try { const rows = await api<WorkItem[]>('/api/tasks'); if (token === request.current) setTasks(rows); }
    catch (e) { if (token === request.current) setError((e as Error).message); }
    finally { if (token === request.current) setLoading(false); }
  }
  useEffect(() => {
    const updateDay = () => setToday(localDay());
    updateDay(); setMonth(localDay().slice(0, 7) + '-01'); void load();
    const timer = setInterval(updateDay, 60000);
    const refresh = () => void load();
    window.addEventListener('peopleflow:tasks-updated', refresh);
    return () => { request.current++; clearInterval(timer); window.removeEventListener('peopleflow:tasks-updated', refresh); };
  }, []);
  const projects = Array.from(new Map(tasks.map(task => [task.projectId ? `id:${task.projectId}` : `name:${task.projectName}`, task.projectName])).entries()).sort((a,b)=>a[1].localeCompare(b[1]));
  const owners = Array.from(new Set(tasks.map(task => task.owner))).sort();
  const scoped = tasks.filter(task => (!project || project === (task.projectId ? `id:${task.projectId}` : `name:${task.projectName}`)) && (!owner || owner === task.owner) && (!search || `PF-${task.id} ${task.title} ${task.description || ''}`.toLowerCase().includes(search.toLowerCase())) && (type === 'all' || (type === 'delivery' ? isDeliveryWork(task) : task.taskType === type)));
  const counts = today ? planningCounts(scoped, today) : null;
  const shown = scoped.filter(task => (includeDone || !isFinished(task)) && matchesAttention(task, attention, today));
  const bounds = month ? monthWindow(month) : null;
  const days = month ? calendarDays(month) : [];
  const periodTasks = bounds ? shown.filter(task => overlapsWindow(task, bounds.start, bounds.end)) : [];
  const agendaTasks = (attention ? shown : periodTasks).slice().sort((a,b)=>(a.dueDate || a.startDate || '9999').localeCompare(b.dueDate || b.startDate || '9999') || a.title.localeCompare(b.title));
  const undated = shown.filter(task => !taskSpan(task));
  function inspect(filter: AttentionFilter) { setAttention(filter); setLayout('agenda'); }
  function changeMonth(offset: number) { if (month) setMonth(monthWindow(month, offset).start); setAttention(''); }
  function open(task: WorkItem) { setTaskId(task.id); }
  const overdue = (task: WorkItem) => matchesAttention(task, 'overdue', today);
  const taskTitle = (task: WorkItem) => `PF-${task.id} · ${task.title} · ${task.owner} · ${task.status}${task.dueDate ? ' · Due ' + dayLabel(task.dueDate.slice(0,10)) : ''}`;

  return <section className={s.planner} aria-label="Work calendar and timeline">
    <div className={s.intro}><p>Plan deadlines across your shared projects. Open any item to change its dates, ownership, or details.</p><button type="button" onClick={load} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh schedule'}</button></div>
    {error && <div className={s.error} role="alert">{error} <button type="button" onClick={load}>Retry schedule</button></div>}
    <div className={s.metrics} aria-label="Schedule attention filters">{([['open','Open work'],['overdue','Overdue'],['dueSoon','Due in 7 days'],['noDue','No deadline'],['noEstimate','No estimate']] as const).map(([key,label])=><button type="button" key={key} aria-pressed={attention===key} onClick={()=>inspect(key)} disabled={!counts || loading}><strong>{counts?.[key] ?? '—'}</strong><span>{label}</span></button>)}</div>
    <p className={s.hint}>Attention counts cover open tasks and requests across all dates, within your project, owner, and search filters.</p>
    <div className={s.filters}>
      <label>Search work<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Title or PF-123"/></label>
      <label>Project<select value={project} onChange={e=>setProject(e.target.value)}><option value="">All accessible projects</option>{projects.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      <label>Assigned to<select value={owner} onChange={e=>setOwner(e.target.value)}><option value="">All owners</option>{owners.map(person=><option key={person}>{person}</option>)}</select></label>
      <label>Work types<select value={type} onChange={e=>setType(e.target.value)}><option value="delivery">Tasks & requests</option><option value="Story">Stories</option><option value="Epic">Epics</option><option value="all">All work types</option></select></label>
      <label className={s.check}><input type="checkbox" checked={includeDone} onChange={e=>setIncludeDone(e.target.checked)}/>Include completed</label>
      <button type="button" onClick={()=>{setProject('');setOwner('');setSearch('');setType('delivery');setIncludeDone(false);setAttention('');}}>Reset filters</button>
    </div>
    <div className={s.toolbar}>
      <div className={s.toggle} role="group" aria-label="Schedule view">{(['month','timeline','agenda'] as const).map(value=><button type="button" key={value} aria-pressed={layout===value} onClick={()=>{setLayout(value);if(value!=='agenda')setAttention('');}}>{value==='month'?'Month':value==='timeline'?'Timeline':'Agenda'}</button>)}</div>
      <div className={s.period}><button type="button" aria-label="Previous month" disabled={!month} onClick={()=>changeMonth(-1)}>Previous</button><h2>{month?new Date(`${month}T12:00:00Z`).toLocaleDateString(undefined,{month:'long',year:'numeric',timeZone:'UTC'}):'Loading schedule'}</h2><button type="button" aria-label="Next month" disabled={!month} onClick={()=>changeMonth(1)}>Next</button><button type="button" onClick={()=>{setMonth(localDay().slice(0,7)+'-01');setToday(localDay());setAttention('');}}>Today</button></div>
    </div>
    {attention && <p className={s.scope} role="status">Showing matching open tasks across all dates. <button type="button" onClick={()=>setAttention('')}>Return to selected month</button></p>}
    {loading && !tasks.length ? <p role="status">Loading your accessible work…</p> : <>
      {layout==='month' && <div className={s.calendarScroll}><div className={s.calendar} aria-label="Monthly task deadlines">
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><div className={s.weekday} key={day}>{day}</div>)}
        {days.map(day=>{const entries=shown.filter(task=>(task.dueDate || task.startDate)?.slice(0,10)===day);return <section key={day} className={`${s.day} ${day.slice(0,7)!==month.slice(0,7)?s.outside:''} ${day===today?s.today:''}`} aria-label={dayLabel(day)}><time dateTime={day}>{Number(day.slice(8))}{day===today&&<small>Today</small>}</time>{entries.map(task=><button type="button" key={task.id} title={taskTitle(task)} className={`${s.calendarTask} ${overdue(task)?s.late:''} ${isFinished(task)?s.done:''}`} onClick={()=>open(task)}><small>{task.dueDate?'Due':'Starts'} · PF-{task.id}</small><b>{task.title}</b><small>{task.owner}</small></button>)}</section>;})}
      </div><p className={s.hint}>Items appear on their deadline, or their start date when no deadline is set. Use Timeline to see the full planned duration.</p></div>}
      {layout==='timeline' && bounds && <><div className={s.timelineScroll}><div className={s.timeline} style={{minWidth:`${220 + Number(bounds.end.slice(8))*32}px`}} aria-label="Task duration timeline"><div className={s.timelineHeader}><b>Work item & owner</b><div className={s.ruler}>{Array.from({length:Number(bounds.end.slice(8))},(_,i)=><span key={i} className={shiftDay(bounds.start,i)===today?s.todayTick:''}>{i+1}</span>)}</div></div>{periodTasks.map(task=>{const position=timelinePosition(task,bounds.start,bounds.end)!;return <div className={s.timelineRow} key={task.id}><button type="button" className={s.rowName} title={taskTitle(task)} onClick={()=>open(task)}><b>PF-{task.id} · {task.title}</b><small>{task.owner}</small></button><div className={s.track} style={{backgroundSize:`${100/Number(bounds.end.slice(8))}% 100%`}}><button type="button" aria-label={taskTitle(task)} title={`${taskSpan(task)?.start} to ${taskSpan(task)?.end}${position.startsBefore?' · starts before this month':''}${position.endsAfter?' · ends after this month':''}`} onClick={()=>open(task)} className={`${s.bar} ${overdue(task)?s.late:''} ${isFinished(task)?s.done:''}`} style={{left:`${position.left}%`,width:`${position.width}%`}}><span>{task.status}</span></button></div></div>;})}{!periodTasks.length&&<p className={s.empty}>No dated work overlaps this month. Choose another month or open the undated work below.</p>}</div></div><p className={s.hint}>Bars show start-to-due ranges, clipped to the month. Single-date items span one day. Open a bar to edit its dates.</p></>}
      {layout==='agenda' && <div className={s.agenda}>{agendaTasks.map(task=><button type="button" key={task.id} className={s.agendaItem} onClick={()=>open(task)}><div className={overdue(task)?s.overdueText:''}><b>{task.dueDate?dayLabel(task.dueDate.slice(0,10)):task.startDate?dayLabel(task.startDate.slice(0,10)):'No dates'}</b><small>{overdue(task)?'Overdue':task.dueDate?'Deadline':task.startDate?'Starts':'Needs scheduling'}</small></div><div><b>PF-{task.id} · {task.title}</b><small>{task.projectName} · {task.owner} · {task.status}</small><small>{formatWorkMinutes(task.loggedMinutes||0)} worked{task.estimateMinutes!=null?` / ${formatWorkMinutes(task.estimateMinutes)} estimated`:' · No estimate'}</small></div><span className={s.priority}>{task.priority}</span></button>)}{!agendaTasks.length&&<p className={s.empty}>No work matches this view. Try another month or reset your filters.</p>}</div>}
      {!attention && undated.length>0 && <details className={s.unscheduled}><summary>{undated.length} items without start or due dates</summary><p>These items are saved, but cannot appear on a calendar until you add a date.</p>{undated.map(task=><button type="button" key={task.id} onClick={()=>open(task)}>PF-{task.id} · {task.title}<small>{task.owner} · Add dates in work item details</small></button>)}</details>}
    </>}
    {taskId && <TaskDialog key={taskId} taskId={taskId} onClose={()=>setTaskId(null)} onSaved={()=>{window.dispatchEvent(new Event('peopleflow:tasks-updated'));}}/>}
  </section>;
}
