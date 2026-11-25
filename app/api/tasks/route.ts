import {dispatchAutomations} from '@/lib/automation-dispatch';
import { resolveTaskWorkflow } from '@/lib/workflow-assignment';
import { NextResponse } from 'next/server';
import { ensureDatabase, sql } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { canAccessTask } from '@/lib/task-access';
import { normalizeTaskLabels, validateTaskInput } from '@/lib/work-items';

export async function GET(request: Request) {
  const user = await getCurrentUser(request);
  try {
    if (!await ensureDatabase()) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const params = new URL(request.url).searchParams;
    if (params.has('id')) {
      const id = Number(params.get('id'));
      if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: 'Choose a valid task' }, { status: 400 });
      if (!await canAccessTask(user, id)) return NextResponse.json({ error: 'Task unavailable' }, { status: 404 });
      const rows = await sql!`SELECT id, title, (SELECT COALESCE(SUM(minutes),0)::int FROM work_logs wl WHERE NOT wl.voided AND wl.task_id IN(SELECT id FROM work_tree_ids(tasks.id))) AS "loggedMinutes", task_type AS "taskType", story_id AS "storyId",(SELECT title FROM tasks story WHERE story.id=tasks.story_id) AS "storyTitle",COALESCE(epic_id,(SELECT epic_id FROM tasks story WHERE story.id=tasks.story_id)) AS "rootEpicId",(SELECT title FROM tasks epic WHERE epic.id=COALESCE(tasks.epic_id,(SELECT epic_id FROM tasks story WHERE story.id=tasks.story_id))) AS "rootEpicTitle", epic_id AS "epicId", (SELECT title FROM tasks parent WHERE parent.id=tasks.epic_id) AS "epicTitle", (SELECT COUNT(*)::int FROM subtasks sub WHERE sub.task_id=tasks.id) AS "subtaskCount", (SELECT COUNT(*)::int FROM subtasks sub WHERE sub.task_id=tasks.id AND sub.completed) AS "subtaskCompleted", (SELECT COUNT(*)::int FROM tasks child WHERE (child.epic_id=tasks.id OR child.story_id=tasks.id)) AS "childCount", (SELECT COUNT(*)::int FROM tasks child WHERE (child.epic_id=tasks.id OR child.story_id=tasks.id) AND child.completed) AS "childCompleted", project_name AS "projectName", (SELECT p.id FROM projects p WHERE p.name = tasks.project_name AND tasks.project_name <> 'General' AND NOT p.archived ORDER BY p.id LIMIT 1) AS "projectId", owner, priority, status, due_date AS "dueDate", completed, start_date AS "startDate",estimate_minutes AS "estimateMinutes",description, labels, cycle_id AS "cycleId", workflow_state_id AS "workflowStateId", module_id AS "moduleId",updated_at::text AS "updatedAt" FROM tasks WHERE id = ${id}`;
      if (!rows.length) return NextResponse.json({ error: 'Task unavailable' }, { status: 404 });
      return NextResponse.json({ ...rows[0], canEdit: user.accessRole !== 'viewer' });
    }
    const mine = params.get('mine') === 'true';
    const projectFilter=params.has('projectId')?Number(params.get('projectId')):null;
    if(projectFilter!==null&&(!Number.isInteger(projectFilter)||projectFilter<1))return NextResponse.json({error:'Choose a valid project'},{status:400});
    const rows = await sql!`SELECT id, title, (SELECT COALESCE(SUM(minutes),0)::int FROM work_logs wl WHERE NOT wl.voided AND wl.task_id IN(SELECT id FROM work_tree_ids(tasks.id))) AS "loggedMinutes", task_type AS "taskType", story_id AS "storyId",(SELECT title FROM tasks story WHERE story.id=tasks.story_id) AS "storyTitle",COALESCE(epic_id,(SELECT epic_id FROM tasks story WHERE story.id=tasks.story_id)) AS "rootEpicId",(SELECT title FROM tasks epic WHERE epic.id=COALESCE(tasks.epic_id,(SELECT epic_id FROM tasks story WHERE story.id=tasks.story_id))) AS "rootEpicTitle", epic_id AS "epicId", (SELECT title FROM tasks parent WHERE parent.id=tasks.epic_id) AS "epicTitle", (SELECT COUNT(*)::int FROM subtasks sub WHERE sub.task_id=tasks.id) AS "subtaskCount", (SELECT COUNT(*)::int FROM subtasks sub WHERE sub.task_id=tasks.id AND sub.completed) AS "subtaskCompleted", (SELECT COUNT(*)::int FROM tasks child WHERE (child.epic_id=tasks.id OR child.story_id=tasks.id)) AS "childCount", (SELECT COUNT(*)::int FROM tasks child WHERE (child.epic_id=tasks.id OR child.story_id=tasks.id) AND child.completed) AS "childCompleted", project_name AS "projectName", (SELECT p.id FROM projects p WHERE p.name = tasks.project_name AND tasks.project_name <> 'General' AND NOT p.archived ORDER BY p.id LIMIT 1) AS "projectId", status, owner, priority, due_date AS "dueDate", completed, start_date AS "startDate",estimate_minutes AS "estimateMinutes",description, labels, cycle_id AS "cycleId", workflow_state_id AS "workflowStateId", module_id AS "moduleId",updated_at::text AS "updatedAt" FROM tasks WHERE (${projectFilter}::integer IS NULL OR project_name IN(SELECT name FROM projects WHERE id=${projectFilter})) AND (${!mine} OR owner = ${user.name}) AND ((project_name = 'General' AND owner = ${user.name}) OR project_name IN (SELECT name FROM projects WHERE NOT archived AND (owner = ${user.name} OR name IN (SELECT project_name FROM project_members WHERE employee_name = ${user.name})))) ORDER BY CASE status WHEN 'In progress' THEN 1 WHEN 'Review' THEN 2 WHEN 'To do' THEN 3 ELSE 4 END, due_date NULLS LAST, id`;
    return NextResponse.json(rows, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Tasks could not load. Please retry.' }, { status: 503 }); }
}

export async function POST(request: Request) {
  const user = await getCurrentUser(request);
  if (user.accessRole === 'viewer') return NextResponse.json({ error: 'Viewers cannot create work' }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body) || !body.title) return NextResponse.json({ error: 'Title is required' }, { status: 400 });
  const validationError = validateTaskInput(body);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });
  try {
    if (!await ensureDatabase()) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const projectName = body.projectName || 'General';
    let projectId: number | null = null;
    if (projectName !== 'General') {
      const projects = await sql!`SELECT id FROM projects WHERE name = ${projectName} AND NOT archived AND (owner = ${user.name} OR name IN (SELECT project_name FROM project_members WHERE employee_name = ${user.name})) ORDER BY id LIMIT 1`;
      if (!projects.length) return NextResponse.json({ error: 'Project unavailable or not shared with you' }, { status: 403 });
      projectId = Number(projects[0].id);
    }
    const workflowError = await resolveTaskWorkflow(body, projectName);
    if (workflowError) return NextResponse.json({error:workflowError},{status:409});
    const moduleId=body.moduleId??null;
    const cycleId = body.cycleId ?? null;
    if (cycleId !== null && projectId === null) return NextResponse.json({ error: 'Personal tasks cannot be assigned to project cycles' }, { status: 400 });
    if(moduleId!==null&&projectName==='General')return NextResponse.json({error:'Personal tasks cannot belong to project modules'},{status:400});
    const labels = normalizeTaskLabels(body.labels ?? []);
    const owner = typeof body.owner === 'string' ? body.owner.trim() : user.name;
    if (projectName === 'General' && owner !== user.name) return NextResponse.json({ error: 'Personal tasks must stay assigned to you. Use a shared project to assign work to someone else.' }, { status: 400 });
    if (projectId !== null && owner !== user.name) {
      const assigned = await sql!`SELECT id FROM projects WHERE id = ${projectId} AND NOT archived AND (owner = ${owner} OR name IN (SELECT project_name FROM project_members WHERE employee_name = ${owner})) LIMIT 1`;
      if (!assigned.length) return NextResponse.json({ error: 'Add this person to the project before assigning work' }, { status: 400 });
    }
    const insert = () => sql!`WITH created AS(INSERT INTO tasks (title, project_name, priority, status, completed, owner, due_date, start_date, task_type, epic_id, story_id, estimate_minutes, recurring_rule, description, labels, cycle_id, workflow_state_id, module_id, created_at) SELECT ${body.title.trim()}, ${projectName}, ${body.priority ?? 'Normal'}, COALESCE((SELECT category FROM project_workflow_states WHERE id=${body.workflowStateId ?? null}),${body.status ?? 'To do'}), COALESCE((SELECT category='Done' FROM project_workflow_states WHERE id=${body.workflowStateId ?? null}),${body.status === 'Done'}), ${owner}, ${body.dueDate || null}, ${body.startDate || null}, ${body.taskType ?? 'Task'}, ${body.epicId ?? null}::integer, ${body.storyId ?? null}::integer, ${body.estimateMinutes ?? null}, ${body.recurringRule ?? null}, ${body.description ?? ''}, ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(labels)}::jsonb)), ${cycleId}::integer, ${body.workflowStateId ?? null}::integer, ${moduleId}::integer, task_edit_stamp(${user.name}) WHERE (${cycleId}::integer IS NULL OR EXISTS(SELECT 1 FROM project_cycles WHERE id = ${cycleId} AND project_id = ${projectId} AND NOT archived)) AND (${moduleId}::integer IS NULL OR EXISTS(SELECT 1 FROM project_modules WHERE id=${moduleId} AND project_id=${projectId} AND NOT archived)) RETURNING id, title, project_name AS "projectName", ${projectId}::integer AS "projectId", status, owner, priority, due_date AS "dueDate", start_date AS "startDate", task_type AS "taskType",epic_id AS "epicId",story_id AS "storyId", estimate_minutes AS "estimateMinutes", recurring_rule AS "recurringRule", completed, description, labels, cycle_id AS "cycleId", workflow_state_id AS "workflowStateId", module_id AS "moduleId",updated_at::text AS "updatedAt"), logged AS(INSERT INTO activity_events(employee_name,event_type,message) SELECT ${user.name},'task_created','Created task: '||title FROM created) SELECT * FROM created`;
    let rows;
    if (cycleId !== null || body.workflowStateId != null || moduleId !== null) {
      const results = await sql!.transaction([sql!`SELECT pg_advisory_xact_lock(hashtext('planning:' || ${String(projectId)}))`, insert()], { isolationLevel: 'ReadCommitted' });
      rows = results[1];
    } else rows = await insert();
    if (!rows.length) return NextResponse.json({ error: 'Cycle or module unavailable, archived, or belongs to another project' }, { status: 409 });
    await dispatchAutomations(rows[0].projectId);const latest=await GET(new Request(new URL('/api/tasks?id='+rows[0].id,request.url),{headers:request.headers}));return latest.ok?NextResponse.json(await latest.json(),{status:201}):NextResponse.json(rows[0],{status:201});
  } catch(error) { return NextResponse.json({error:(error as {code?:string}).code==='23514'?'Use Epic → Story → Task. Choose the correct parent in this project. Personal tasks stay standalone.':'Task could not be saved. Refresh before retrying.'},{status:(error as {code?:string}).code==='23514'?409:503}); }
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser(request);
  if (user.accessRole === 'viewer') return NextResponse.json({ error: 'Viewers cannot change work' }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Number.isSafeInteger(Number(body.id)) || Number(body.id) < 1) return NextResponse.json({ error: 'Task id is required' }, { status: 400 });
  const validationError = validateTaskInput(body);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });
  if (typeof body.title === 'string') body.title = body.title.trim();
  if (body.status) body.completed = body.status === 'Done';
  else if (typeof body.completed === 'boolean') body.status = body.completed ? 'Done' : 'To do';
  try {
    if (!await ensureDatabase()) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    if (!await canAccessTask(user, Number(body.id), true)) return NextResponse.json({ error: 'Task unavailable' }, { status: 404 });
    if (typeof body.owner === 'string') {
      body.owner = body.owner.trim();
      if (body.owner !== user.name) {
        const taskProjects = await sql!`SELECT project_name FROM tasks WHERE id = ${Number(body.id)}`;
        if (!taskProjects.length) return NextResponse.json({ error: 'Task unavailable' }, { status: 404 });
        if (taskProjects[0].project_name === 'General') return NextResponse.json({ error: 'Personal tasks must stay assigned to you. Use a shared project to assign work to someone else.' }, { status: 400 });
        const assigned = await sql!`SELECT id FROM projects WHERE name = ${taskProjects[0].project_name} AND NOT archived AND (owner = ${body.owner} OR name IN (SELECT project_name FROM project_members WHERE employee_name = ${body.owner})) LIMIT 1`;
        if (!assigned.length) return NextResponse.json({ error: 'Add this person to the project before assigning work' }, { status: 400 });
      }
    }
    if (body.workflowStateId != null) {
      const current = await sql!`SELECT project_name FROM tasks WHERE id=${Number(body.id)}`;
      const workflowError = await resolveTaskWorkflow(body, current[0]?.project_name || 'General');
      if (workflowError) return NextResponse.json({error:workflowError},{status:409});
      body.completed = body.status === 'Done';
    }
    const moduleId=body.moduleId??null;
    const cycleId = body.cycleId ?? null;
    let projectId: number | null = null;
    if (cycleId !== null || body.workflowStateId != null || moduleId !== null) {
      const projects = await sql!`SELECT p.id FROM tasks t JOIN projects p ON p.name = t.project_name WHERE t.id = ${Number(body.id)} AND t.project_name <> 'General' AND NOT p.archived AND (p.owner = ${user.name} OR p.name IN (SELECT project_name FROM project_members WHERE employee_name = ${user.name})) ORDER BY p.id LIMIT 1`;
      if (!projects.length) return NextResponse.json({ error: 'Personal tasks cannot be assigned to project cycles' }, { status: 400 });
      projectId = Number(projects[0].id);
    }
    const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);
    const labels = normalizeTaskLabels(body.labels ?? []);
    const update = () => sql!`WITH changed AS(UPDATE tasks SET title = COALESCE(${body.title ?? null}, title), status = COALESCE((SELECT category FROM project_workflow_states WHERE id=${body.workflowStateId ?? null}),${body.status ?? null}, status), owner = COALESCE(${body.owner ?? null}, owner), priority = COALESCE(${body.priority ?? null}, priority), due_date = CASE WHEN ${has('dueDate')} THEN ${body.dueDate || null}::date ELSE due_date END, start_date = CASE WHEN ${has('startDate')} THEN ${body.startDate||null}::date ELSE start_date END, task_type = COALESCE(${body.taskType ?? null}, task_type), epic_id=CASE WHEN ${has('epicId')} THEN ${body.epicId??null}::integer ELSE epic_id END,story_id=CASE WHEN ${has('storyId')} THEN ${body.storyId??null}::integer ELSE story_id END, estimate_minutes = CASE WHEN ${has('estimateMinutes')} THEN ${body.estimateMinutes??null}::integer ELSE estimate_minutes END, recurring_rule = COALESCE(${body.recurringRule ?? null}, recurring_rule), completed = COALESCE((SELECT category='Done' FROM project_workflow_states WHERE id=${body.workflowStateId ?? null}),${body.completed ?? null}, completed), description = COALESCE(${body.description ?? null}, description), labels = CASE WHEN ${has('labels')} THEN ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(labels)}::jsonb)) ELSE labels END, cycle_id = CASE WHEN ${has('cycleId')} THEN ${cycleId}::integer ELSE cycle_id END, workflow_state_id = CASE WHEN ${has('workflowStateId')} THEN ${body.workflowStateId ?? null}::integer WHEN ${has('status')} AND status IS DISTINCT FROM ${body.status ?? null} THEN NULL ELSE workflow_state_id END, module_id = CASE WHEN ${has('moduleId')} THEN ${moduleId}::integer ELSE module_id END, updated_at = task_edit_stamp(${user.name}) WHERE id = ${Number(body.id)} AND (${body.expectedUpdatedAt ?? null}::timestamptz IS NULL OR updated_at=${body.expectedUpdatedAt ?? null}::timestamptz) AND (${cycleId}::integer IS NULL OR EXISTS(SELECT 1 FROM project_cycles WHERE id = ${cycleId} AND project_id = ${projectId} AND NOT archived)) AND (${moduleId}::integer IS NULL OR EXISTS(SELECT 1 FROM project_modules WHERE id=${moduleId} AND project_id=${projectId} AND NOT archived)) RETURNING id, title, project_name AS "projectName", (SELECT p.id FROM projects p WHERE p.name = tasks.project_name AND tasks.project_name <> 'General' AND NOT p.archived ORDER BY p.id LIMIT 1) AS "projectId", status, owner, priority, due_date AS "dueDate", start_date AS "startDate", task_type AS "taskType",epic_id AS "epicId",story_id AS "storyId", estimate_minutes AS "estimateMinutes", recurring_rule AS "recurringRule", completed, description, labels, cycle_id AS "cycleId", workflow_state_id AS "workflowStateId", module_id AS "moduleId",updated_at::text AS "updatedAt"), logged AS(INSERT INTO activity_events(employee_name,event_type,message) SELECT ${user.name},'task_updated','Updated task: '||title FROM changed) SELECT * FROM changed`;
    let rows;
    if (cycleId !== null || body.workflowStateId != null || moduleId !== null) {
      const results = await sql!.transaction([sql!`SELECT pg_advisory_xact_lock(hashtext('planning:' || ${String(projectId)}))`, update()], { isolationLevel: 'ReadCommitted' });
      rows = results[1];
    } else rows = await update();
    if (!rows.length) return NextResponse.json({ error: 'Task changed or a selected resource is unavailable. Copy your edits and reload before retrying.' }, { status: 409 });
    const task = rows[0] as { title: string };
    await dispatchAutomations(rows[0].projectId);const latest=await GET(new Request(new URL('/api/tasks?id='+rows[0].id,request.url),{headers:request.headers}));return latest.ok?latest:NextResponse.json({...rows[0],canEdit:true});
  } catch(error) { return NextResponse.json({error:(error as {code?:string}).code==='23514'?'Use Epic → Story → Task. Move child work before changing a parent type or unlinking a story.':'Task could not be updated. Refresh before retrying.'},{status:(error as {code?:string}).code==='23514'?409:503}); }
}
