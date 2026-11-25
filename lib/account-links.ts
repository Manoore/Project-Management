import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {sql} from './db';
export const tokenHash=(value:string)=>createHash('sha256').update(value).digest('hex');
export const validEmail=(v:unknown):v is string=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export function mailReady(){return Boolean(process.env.RESEND_API_KEY&&process.env.EMAIL_FROM);}
export async function sendAccountEmail(to:string,subject:string,body:string){if(!mailReady())return false;const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{authorization:`Bearer ${process.env.RESEND_API_KEY}`,'content-type':'application/json'},body:JSON.stringify({from:process.env.EMAIL_FROM,to:[to],subject,text:body}),signal:AbortSignal.timeout(10000)});if(!result.ok)throw Error('Email provider rejected delivery');return true;}
export async function issueLink(kind:'invite'|'reset',email:string,base:string,actor:string|null,role='member',team='Unassigned'){
 const raw=randomBytes(32).toString('hex'),id=randomUUID(),hash=tokenHash(raw);const rows=await sql!.transaction([sql!`SELECT pg_advisory_xact_lock(hashtext('account-link:'||${email}))`,sql!`UPDATE account_tokens SET consumed_at=NOW() WHERE email=${email} AND kind=${kind} AND consumed_at IS NULL`,sql!`INSERT INTO account_tokens(id,token_hash,kind,email,employee_name,access_role,team,created_by,expires_at) VALUES(${id}::uuid,${hash},${kind},${email},(SELECT employee_name FROM password_accounts WHERE email=${email}),${role},${team},${actor},NOW()+CASE WHEN ${kind}='invite' THEN INTERVAL '48 hours' ELSE INTERVAL '30 minutes' END) RETURNING expires_at AS "expiresAt"`],{isolationLevel:'ReadCommitted'});
 return{id,link:`${base}/account/accept#token=${raw}`,expiresAt:rows[2][0].expiresAt};
}
