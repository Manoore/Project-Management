import {createHash} from 'node:crypto';
import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {workspaceAccess,failure,date} from '@/lib/route-access';
import {canAccessTask} from '@/lib/task-access';
import {positiveId} from '@/lib/operations-input';

function validation(b:any){
  if(!b||!date(b.workDate)||!Number.isInteger(b.minutes)||b.minutes<1||b.minutes>1440||typeof b.note!=='string'||b.note.length>2000)return 'Enter a valid work date, 1–1440 minutes, and a note up to 2000 characters';
  try{const today=new Intl.DateTimeFormat('en-CA',{timeZone:b.timeZone||'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());if(b.workDate>today)return 'Worked time cannot be logged in the future';}catch{return 'Choose a valid time zone';}
  return null;
}
export async function GET(request:Request){try{
  const user=await workspaceAccess(request);if(user instanceof NextResponse)return user;const taskId=Number(new URL(request.url).searchParams.get('taskId'));
  if(!positiveId(taskId))return NextResponse.json({error:'Choose a valid work item'},{status:400});if(!await canAccessTask(user,taskId))return NextResponse.json({error:'Work item unavailable'},{status:404});
  const [entries,totals]=await Promise.all([
    sql!`SELECT w.id::integer,w.task_id AS "taskId",w.subtask_id AS "subtaskId",s.title AS "subtaskTitle",w.employee_name AS "employeeName",COALESCE(e.display_name,e.name,w.employee_name) AS "displayName",w.work_date AS "workDate",w.minutes,w.note,w.version,(w.employee_name=${user.name} AND ${user.accessRole!=='viewer'}) AS "canEdit" FROM work_logs w LEFT JOIN subtasks s ON s.id=w.subtask_id LEFT JOIN employees e ON e.name=w.employee_name WHERE w.task_id=${taskId} AND NOT w.voided ORDER BY w.work_date DESC,w.id DESC`,
    sql!`SELECT COALESCE(SUM(w.minutes) FILTER(WHERE w.task_id=${taskId} AND w.subtask_id IS NULL),0)::int AS "directMinutes",COALESCE(SUM(w.minutes) FILTER(WHERE w.task_id=${taskId} AND w.subtask_id IS NOT NULL),0)::int AS "subtaskMinutes",COALESCE(SUM(w.minutes) FILTER(WHERE w.task_id<>${taskId}),0)::int AS "linkedMinutes" FROM work_logs w WHERE NOT w.voided AND w.task_id IN(SELECT id FROM work_tree_ids(${taskId}))`
  ]);
  const bySubtask:Record<string,number>={};for(const item of entries)if(item.subtaskId)bySubtask[item.subtaskId]=(bySubtask[item.subtaskId]||0)+item.minutes;
  return NextResponse.json({entries,totals:totals[0],bySubtask,canWrite:user.accessRole!=='viewer'},{headers:{'Cache-Control':'no-store'}});
}catch(e){return failure(e);}}

export async function POST(request:Request){try{
  const user=await workspaceAccess(request,true);if(user instanceof NextResponse)return user;const b=await request.json();const error=validation(b);if(error)return NextResponse.json({error},{status:400});
  if(!positiveId(b.taskId)||b.subtaskId!=null&&!positiveId(b.subtaskId)||!/^[-0-9a-f]{36}$/i.test(b.clientKey||''))return NextResponse.json({error:'Choose a work item, subtask, and valid save key'},{status:400});
  if(!await canAccessTask(user,b.taskId,true))return NextResponse.json({error:'Work item unavailable'},{status:404});
  const hash=createHash('sha256').update(JSON.stringify([b.taskId,b.subtaskId??null,b.workDate,b.minutes,b.note.trim()])).digest('hex');
  const result=await sql!.transaction([
    sql!`SELECT pg_advisory_xact_lock(hashtext(${`work-log-key:${user.name}:${b.clientKey}`}))`,
    sql!`SELECT pg_advisory_xact_lock(hashtext(${`work-log-day:${user.name}:${b.workDate}`}))`,
    sql!`WITH existing AS(SELECT id,request_hash,voided FROM work_logs WHERE employee_name=${user.name} AND client_key=${b.clientKey}::uuid),saved AS(INSERT INTO work_logs(task_id,subtask_id,employee_name,work_date,minutes,note,client_key,request_hash) SELECT ${b.taskId},${b.subtaskId??null},${user.name},${b.workDate}::date,${b.minutes},${b.note.trim()},${b.clientKey}::uuid,${hash} WHERE NOT EXISTS(SELECT 1 FROM existing) AND COALESCE((SELECT SUM(minutes) FROM work_logs WHERE employee_name=${user.name} AND work_date=${b.workDate}::date AND NOT voided),0)+${b.minutes}<=1440 RETURNING id,request_hash,voided) SELECT id::integer,request_hash AS "requestHash",voided FROM saved UNION ALL SELECT id::integer,request_hash,voided FROM existing`
  ],{isolationLevel:'ReadCommitted'});
  const saved=result[2][0];if(!saved)return NextResponse.json({error:'Your logged time would exceed 24 hours for this date'},{status:409});if(saved.requestHash!==hash)return NextResponse.json({error:'This save key was already used for a different time entry'},{status:409});return NextResponse.json({id:saved.id,voided:saved.voided},{status:201});
}catch(e){return failure(e);}}

export async function PATCH(request:Request){try{
  const user=await workspaceAccess(request,true);if(user instanceof NextResponse)return user;const b=await request.json(),error=validation(b);if(error||!positiveId(b.id)||!positiveId(b.version))return NextResponse.json({error:error||'Choose the current time entry revision'},{status:400});
  const current=(await sql!`SELECT task_id,work_date::text AS "workDate" FROM work_logs WHERE id=${b.id} AND employee_name=${user.name} AND NOT voided`)[0];if(!current||!await canAccessTask(user,current.task_id,true))return NextResponse.json({error:'Time entry unavailable or belongs to someone else'},{status:404});
  const dates=[current.workDate,b.workDate].sort();const result=await sql!.transaction([
    sql!`SELECT pg_advisory_xact_lock(hashtext(${`work-log-day:${user.name}:${dates[0]}`}))`,sql!`SELECT pg_advisory_xact_lock(hashtext(${`work-log-day:${user.name}:${dates[1]}`}))`,
    sql!`UPDATE work_logs SET work_date=${b.workDate}::date,minutes=${b.minutes},note=${b.note.trim()},version=version+1,updated_at=NOW() WHERE id=${b.id} AND employee_name=${user.name} AND version=${b.version} AND NOT voided AND COALESCE((SELECT SUM(minutes) FROM work_logs WHERE employee_name=${user.name} AND work_date=${b.workDate}::date AND NOT voided AND id<>${b.id}),0)+${b.minutes}<=1440 RETURNING id::integer,version`
  ],{isolationLevel:'ReadCommitted'});return result[2][0]?NextResponse.json(result[2][0]):NextResponse.json({error:'This entry changed, or logged time would exceed 24 hours for the date'},{status:409});
}catch(e){return failure(e);}}

export async function DELETE(request:Request){try{
  const user=await workspaceAccess(request,true);if(user instanceof NextResponse)return user;const b=await request.json();if(!positiveId(b.id)||!positiveId(b.version))return NextResponse.json({error:'Choose the current time entry revision'},{status:400});const row=(await sql!`SELECT task_id FROM work_logs WHERE id=${b.id} AND employee_name=${user.name} AND NOT voided`)[0];if(!row||!await canAccessTask(user,row.task_id,true))return NextResponse.json({error:'Time entry unavailable'},{status:404});const saved=await sql!`UPDATE work_logs SET voided=TRUE,version=version+1,updated_at=NOW() WHERE id=${b.id} AND employee_name=${user.name} AND version=${b.version} AND NOT voided RETURNING id::integer`;return saved[0]?NextResponse.json({ok:true}):NextResponse.json({error:'Entry changed. Refresh before removing it.'},{status:409});
}catch(e){return failure(e);}}
