import {NextResponse} from 'next/server';
import {ensureDatabase,sql} from './db';
import {getCurrentUser,canManageProjects,type CurrentUser} from './auth';
export function failure(error:unknown){const code=(error as {code?:string}).code;return NextResponse.json({error:error instanceof SyntaxError?'Provide valid JSON':code==='23505'?'This record already exists':code==='23514'?'One or more values are invalid':'The operation could not finish. Refresh before retrying.'},{status:error instanceof SyntaxError?400:code==='23505'?409:code==='23514'?400:503});}
export async function workspaceAccess(request:Request,write=false,manage=false):Promise<CurrentUser|NextResponse>{
 if(write&&request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid request origin'},{status:403});
 if(!await ensureDatabase())return NextResponse.json({error:'Database unavailable. Nothing was saved.'},{status:503});
 const user=await getCurrentUser(request).catch(()=>null);if(!user)return NextResponse.json({error:'Please sign in'},{status:401});
 if(write&&user.accessRole==='viewer'||manage&&!canManageProjects(user))return NextResponse.json({error:manage?'Manager access is required':'Viewers have read-only access'},{status:403});return user;
}
export function secureRoute(handler:(request:Request)=>Promise<NextResponse>,write=false,manage=false){return async(request:Request)=>{try{const access=await workspaceAccess(request,write,manage);if(access instanceof NextResponse)return access;return await handler(request);}catch(error){return failure(error);}};}
export async function projectByName(user:CurrentUser,name:unknown){if(typeof name!=='string'||name==='General')return null;const rows=await sql!`SELECT id,name,owner,team FROM projects WHERE name=${name} AND NOT archived AND(owner=${user.name} OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_name=projects.name AND m.employee_name=${user.name}))`;return rows[0]||null;}
export const text=(v:unknown,max=200)=>typeof v==='string'&&Boolean(v.trim())&&v.trim().length<=max;
export const date=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export async function eligibleOwner(projectName:string,owner:unknown){if(!text(owner,150))return false;const rows=await sql!`SELECT e.name FROM employees e JOIN projects p ON p.name=${projectName} AND NOT p.archived WHERE e.name=${owner as string} AND e.active AND(p.owner=e.name OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_name=p.name AND m.employee_name=e.name))`;return Boolean(rows[0]);}
