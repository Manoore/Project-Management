import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {workspaceAccess,failure} from '@/lib/route-access';
import {helpGuideIds} from '@/lib/help-content';
export async function GET(request:Request){try{
 const user=await workspaceAccess(request);if(user instanceof NextResponse)return user;
 const rows=await sql!`SELECT guide_id AS "guideId",reviewed_at AS "reviewedAt" FROM help_progress WHERE employee_name=${user.name} ORDER BY reviewed_at`;
 return NextResponse.json(rows,{headers:{'Cache-Control':'no-store'}});
}catch(error){return failure(error);}}
export async function PATCH(request:Request){try{
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid request origin'},{status:403});
 // Reviewing guidance is a personal preference, including for read-only viewers.
 const user=await workspaceAccess(request);if(user instanceof NextResponse)return user;
 const body=await request.json().catch(()=>null);
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['guideId','completed'].includes(key))||!helpGuideIds.has(body.guideId)||typeof body.completed!=='boolean')return NextResponse.json({error:'Choose a valid guide and review state'},{status:400});
 if(body.completed)await sql!`INSERT INTO help_progress(employee_name,guide_id) VALUES(${user.name},${body.guideId}) ON CONFLICT DO NOTHING`;
 else await sql!`DELETE FROM help_progress WHERE employee_name=${user.name} AND guide_id=${body.guideId}`;
 return NextResponse.json({guideId:body.guideId,completed:body.completed});
}catch(error){return failure(error);}}
