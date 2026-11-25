import {sql} from './db';
export async function dispatchAutomations(projectId:number|null|undefined){if(!projectId)return;try{await sql!`SELECT process_automation_work(NOW(),${projectId}::integer) AS result`;}catch{ // Events remain durable for the scheduled worker; a task save must not be reported as unsaved.
 return;
}}
