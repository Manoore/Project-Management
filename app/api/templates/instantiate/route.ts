import {createHash} from 'node:crypto';
import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {workspaceAccess,failure,text} from '@/lib/route-access';
import {templateDefinition} from '@/lib/template-input';
import {positiveId} from '@/lib/operations-input';
export async function POST(request:Request){try{const user=await workspaceAccess(request,true,true);if(user instanceof NextResponse)return user;const b=await request.json();if(!positiveId(b.templateId)||!text(b.name,120)||!text(b.owner,150)||!text(b.team,100)||!text(b.product,100)||!/^[-0-9a-f]{36}$/i.test(b.clientKey||''))return NextResponse.json({error:'Choose a template, project name, owner, team, product, and launch key'},{status:400});const source=await sql!`SELECT definition FROM project_templates WHERE id=${b.templateId} AND NOT archived`;if(!source[0]||!templateDefinition(source[0].definition))return NextResponse.json({error:'Template unavailable or needs updating'},{status:404});const hash=createHash('sha256').update(JSON.stringify([b.templateId,b.name.trim(),b.owner,b.team,b.product])).digest('hex');const rows=await sql!`SELECT instantiate_template(${b.templateId},${user.name},${b.name.trim()},${b.owner},${b.team},${b.product},${b.clientKey}::uuid,${hash}) AS result`;return NextResponse.json(rows[0].result,{status:201});}catch(e){return failure(e);}}
