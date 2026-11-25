import {NextResponse} from 'next/server';
import {sql} from './db';
import {taskRequest} from './task-request';
import {canAccessTask} from './task-access';
import {failure,text} from './route-access';
export function metadataHandlers(kind:'tags'|'fields'|'watchers'){
 return {
 GET:async(request:Request)=>{try{const id=Number(new URL(request.url).searchParams.get('taskId')),user=await taskRequest(request,id);if(user instanceof NextResponse)return user;const rows=kind==='tags'?await sql!`SELECT id,task_id AS "taskId",tag FROM task_tags WHERE task_id=${id} ORDER BY tag`:kind==='fields'?await sql!`SELECT id,task_id AS "taskId",field_key AS "fieldKey",field_value AS "fieldValue" FROM task_custom_fields WHERE task_id=${id} ORDER BY field_key`:await sql!`SELECT id,task_id AS "taskId",employee_name AS "employeeName" FROM task_watchers WHERE task_id=${id} ORDER BY employee_name`;return NextResponse.json(rows,{headers:{'Cache-Control':'no-store'}});}catch(e){return failure(e);}},
 POST:async(request:Request)=>{try{const b=await request.json(),user=await taskRequest(request,b.taskId,true);if(user instanceof NextResponse)return user;let rows;
 if(kind==='tags'){if(!text(b.tag,30))return NextResponse.json({error:'Use a tag of 1–30 characters'},{status:400});rows=await sql!`INSERT INTO task_tags(task_id,tag) VALUES(${b.taskId},${b.tag.trim()}) ON CONFLICT(task_id,tag) DO UPDATE SET tag=EXCLUDED.tag RETURNING id,task_id AS "taskId",tag`;}
 else if(kind==='fields'){if(!text(b.fieldKey,60)||String(b.fieldValue??'').length>2000)return NextResponse.json({error:'Use a field name up to 60 characters and a value up to 2000'},{status:400});rows=await sql!`INSERT INTO task_custom_fields(task_id,field_key,field_value) VALUES(${b.taskId},${b.fieldKey.trim()},${String(b.fieldValue??'')}) ON CONFLICT(task_id,field_key) DO UPDATE SET field_value=EXCLUDED.field_value RETURNING id,task_id AS "taskId",field_key AS "fieldKey",field_value AS "fieldValue"`;}
 else{if(!text(b.employeeName,150)||!await canAccessTask({...user,name:b.employeeName},b.taskId))return NextResponse.json({error:'Choose a person with access to this task'},{status:400});rows=await sql!`INSERT INTO task_watchers(task_id,employee_name) VALUES(${b.taskId},${b.employeeName}) ON CONFLICT(task_id,employee_name) DO UPDATE SET employee_name=EXCLUDED.employee_name RETURNING id,task_id AS "taskId",employee_name AS "employeeName"`;}
 return NextResponse.json(rows[0],{status:201});}catch(e){return failure(e);}},
 DELETE:async(request:Request)=>{try{const b=await request.json(),user=await taskRequest(request,b.taskId,true);if(user instanceof NextResponse)return user;const rows=kind==='tags'?await sql!`DELETE FROM task_tags WHERE task_id=${b.taskId} AND tag=${b.tag??''} RETURNING id`:kind==='fields'?await sql!`DELETE FROM task_custom_fields WHERE task_id=${b.taskId} AND field_key=${b.fieldKey??''} RETURNING id`:await sql!`DELETE FROM task_watchers WHERE task_id=${b.taskId} AND employee_name=${b.employeeName??''} RETURNING id`;return NextResponse.json({ok:Boolean(rows[0])},{status:rows[0]?200:404});}catch(e){return failure(e);}}
 };
}
