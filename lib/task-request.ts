import {NextResponse} from 'next/server';
import {ensureDatabase} from './db';
import {getCurrentUser} from './auth';
import {canAccessTask} from './task-access';
import {positiveId} from './operations-input';
export async function taskRequest(request:Request,taskId:unknown,write=false){
 if(!positiveId(taskId))return NextResponse.json({error:'Choose a valid work item'},{status:400});
 if(write&&request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid request origin'},{status:403});
 if(!await ensureDatabase())return NextResponse.json({error:'Database unavailable'},{status:503});
 const user=await getCurrentUser(request).catch(()=>null);if(!user)return NextResponse.json({error:'Please sign in'},{status:401});
 if(write&&user.accessRole==='viewer')return NextResponse.json({error:'Viewers have read-only access'},{status:403});
 if(!await canAccessTask(user,taskId,write))return NextResponse.json({error:'Work item unavailable'},{status:404});
 return user;
}
