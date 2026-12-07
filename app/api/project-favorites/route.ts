import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {workspaceAccess,failure} from '@/lib/route-access';
import {positiveId} from '@/lib/operations-input';
export async function GET(request:Request){try{const user=await workspaceAccess(request);if(user instanceof NextResponse)return user;return NextResponse.json(await sql!`SELECT f.project_id AS "projectId" FROM project_favorites f JOIN projects p ON p.id=f.project_id WHERE f.employee_name=${user.name} AND NOT p.archived AND(p.owner=${user.name} OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_name=p.name AND m.employee_name=${user.name}))`,{headers:{'Cache-Control':'no-store'}});}catch(e){return failure(e);}}
export async function PATCH(request:Request){try{
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid request origin'},{status:403});
 const user=await workspaceAccess(request);if(user instanceof NextResponse)return user;
 const b=await request.json().catch(()=>null);if(!b||typeof b!=='object'||Array.isArray(b))return NextResponse.json({error:'Provide a valid favorite request'},{status:400});if(!positiveId(b.projectId)||typeof b.favorite!=='boolean')return NextResponse.json({error:'Choose a project and favorite state'},{status:400});
 const project=await sql!`SELECT id FROM projects p WHERE id=${b.projectId} AND NOT archived AND(owner=${user.name} OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_name=p.name AND m.employee_name=${user.name}))`;
 if(!project.length)return NextResponse.json({error:'Project unavailable'},{status:404});
 if(b.favorite)await sql!`INSERT INTO project_favorites(employee_name,project_id) VALUES(${user.name},${b.projectId}) ON CONFLICT DO NOTHING`;else await sql!`DELETE FROM project_favorites WHERE employee_name=${user.name} AND project_id=${b.projectId}`;
 return NextResponse.json({projectId:b.projectId,favorite:b.favorite});
 }catch(e){return failure(e);}}
