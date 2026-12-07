import {createHash} from 'node:crypto';
import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {workspaceAccess,failure} from '@/lib/route-access';
import {positiveId} from '@/lib/operations-input';
import {validateTransferRows} from '@/lib/work-transfer';
import {dispatchAutomations} from '@/lib/automation-dispatch';
export async function POST(request:Request){try{
 const user=await workspaceAccess(request,true);if(user instanceof NextResponse)return user;
 const b=await request.json().catch(()=>null);if(!b||typeof b!=='object'||Array.isArray(b))return NextResponse.json({error:'Provide a valid import request'},{status:400});if(!positiveId(b.projectId)||!positiveId(b.storyId)||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(b.clientKey||'')||!/^[0-9a-f-]{36}$/i.test(b.clientKey))return NextResponse.json({error:'Choose a project, parent story, and valid import key'},{status:400});
 if(JSON.stringify(b.rows||[]).length>1000000)return NextResponse.json({error:'Use an import smaller than 1 MB'},{status:400});
 const invalid=validateTransferRows(b.rows);if(invalid)return NextResponse.json({error:invalid},{status:400});
 const hash=createHash('sha256').update(JSON.stringify(['import',b.projectId,b.storyId,b.rows])).digest('hex');
 const rows=await sql!`SELECT create_work_batch(${b.projectId},${b.storyId},${user.name},${b.clientKey}::uuid,${hash},${JSON.stringify(b.rows)}::jsonb) AS result`;
 await dispatchAutomations(b.projectId);
 return NextResponse.json(rows[0].result,{status:201,headers:{'Cache-Control':'no-store'}});
 }catch(e){return failure(e);}}
