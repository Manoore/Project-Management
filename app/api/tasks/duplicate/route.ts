import {createHash} from 'node:crypto';
import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {taskRequest} from '@/lib/task-request';
import {failure,text} from '@/lib/route-access';
import {dispatchAutomations} from '@/lib/automation-dispatch';
export async function POST(request:Request){try{
 const b=await request.json().catch(()=>null);if(!b||typeof b!=='object'||Array.isArray(b))return NextResponse.json({error:'Provide a valid copy request'},{status:400});const user=await taskRequest(request,b.taskId,true);if(user instanceof NextResponse)return user;
 if(!text(b.title,200)||typeof b.includeSubtasks!=='boolean'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.clientKey||''))return NextResponse.json({error:'Provide a title, subtask choice, and valid copy key'},{status:400});
 const rows=await sql!`SELECT t.*,p.id AS project_id FROM tasks t JOIN projects p ON p.name=t.project_name AND NOT p.archived WHERE t.id=${b.taskId} AND t.task_type IN('Task','Request') AND t.story_id IS NOT NULL`;
 const source=rows[0];if(!source)return NextResponse.json({error:'Only tasks and requests under a project story can be duplicated'},{status:400});
 const children=b.includeSubtasks?await sql!`SELECT title FROM subtasks WHERE task_id=${source.id} ORDER BY id`:[];
 const item={title:b.title.trim(),taskType:source.task_type,owner:user.name,status:'To do',priority:source.priority,description:source.description||'',labels:source.labels||[],estimateMinutes:source.estimate_minutes??null,dueDate:null,startDate:null,subtasks:children};
 const hash=createHash('sha256').update(JSON.stringify(['duplicate',source.id,b.title.trim(),b.includeSubtasks])).digest('hex');
 const saved=await sql!`SELECT create_work_batch(${source.project_id},${source.story_id},${user.name},${b.clientKey}::uuid,${hash},${JSON.stringify([item])}::jsonb) AS result`;
 await dispatchAutomations(source.project_id);
 return NextResponse.json({...saved[0].result,id:saved[0].result.ids[0]},{status:201});
 }catch(e){return failure(e);}}
