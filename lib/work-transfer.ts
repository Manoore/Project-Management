import { normalizeTaskLabels, validateTaskInput } from './work-items';
export const transferColumns = [
  ['title','Task title',['title','summary','name','task name']],
  ['owner','Assigned to',['owner','assignee','assigned to']],
  ['priority','Priority',['priority']], ['status','Status',['status','state']],
  ['dueDate','Due date',['due date','due','deadline']], ['startDate','Start date',['start date','start']],
  ['estimateMinutes','Estimate (minutes)',['estimate minutes','estimated minutes','estimate_minutes']],
  ['description','Description',['description','notes']], ['labels','Labels',['labels','tags']],
  ['taskType','Work type',['type','work type','task type']],
] as const;
export type TransferField = typeof transferColumns[number][0];
export type TransferRow = {title:string;owner:string;priority:string;status:string;dueDate:string|null;startDate:string|null;estimateMinutes:number|null;description:string;labels:string[];taskType:'Task'|'Request'};
export function parseWorkCsv(source:string) {
  if(source.length>1000000)throw new Error('Use a CSV smaller than 1 MB.');
  const input=source.replace(/^\uFEFF/,'');
  const records:string[][]=[];let row:string[]=[],cell='',quoted=false,closed=false;
  const finishCell=()=>{row.push(cell);cell='';closed=false;};
  const finishRow=()=>{finishCell();if(row.some(v=>v.trim()))records.push(row);row=[];if(records.length>201)throw new Error('Import up to 200 work items at a time.');};
  for(let i=0;i<input.length;i++){
    const c=input[i];
    if(quoted){if(c==='"'){if(input[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;}
    else if(c==='"'){if(cell||closed)throw new Error('A quote must begin a CSV field.');quoted=true;}
    else if(c===',')finishCell();
    else if(c==='\n'||c==='\r'){if(c==='\r'&&input[i+1]==='\n')i++;finishRow();}
    else if(closed){if(c!==' '&&c!=='\t')throw new Error('Unexpected text after a quoted CSV field.');}
    else cell+=c;
    if(cell.length>10000)throw new Error('Use fields no longer than 10,000 characters.');
  }
  if(quoted)throw new Error('A quoted CSV field is not closed.');
  if(cell||row.length||closed)finishRow();
  const headers=records.shift()?.map(v=>v.trim())||[];
  if(!headers.length||headers.length>30||headers.some(v=>!v))throw new Error('Include a header row with 1–30 named columns.');
  if(new Set(headers.map(v=>v.toLowerCase())).size!==headers.length)throw new Error('CSV column names must be unique.');
  if(!records.length)throw new Error('Include at least one work item after the header.');
  if(records.some(r=>r.length!==headers.length))throw new Error('Each CSV row must have the same number of columns as the header.');
  return {headers,records};
}
export function suggestWorkMapping(headers:string[]) {
  const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
  return Object.fromEntries(transferColumns.map(([key,,aliases])=>[key,headers.findIndex(h=>aliases.some(a=>normalize(a)===normalize(h)))])) as Record<TransferField,number>;
}
export function validateTransferRows(input:unknown):string|null {
  if(!Array.isArray(input)||!input.length||input.length>200)return 'Import 1–200 work items.';
  for(let i=0;i<input.length;i++){
    const row=input[i];if(!row||typeof row!=='object'||Array.isArray(row))return `Row ${i+2}: provide a work item.`;
    if(!['Task','Request'].includes(row.taskType))return `Row ${i+2}: import Tasks or Requests under the selected story.`;
    if(typeof row.priority!=='string'||typeof row.status!=='string'||typeof row.description!=='string'||!Array.isArray(row.labels))return `Row ${i+2}: include priority, status, description, and labels.`;
    const allowed=['title','owner','priority','status','dueDate','startDate','estimateMinutes','description','labels','taskType'];
    if(Object.keys(row).some(key=>!allowed.includes(key)))return `Row ${i+2}: contains an unsupported field.`;
    const error=validateTaskInput(row);if(error)return `Row ${i+2}: ${error}`;
    if(typeof row.title!=='string'||!row.title.trim()||typeof row.owner!=='string'||!row.owner.trim())return `Row ${i+2}: title and assignee are required.`;
  }
  return null;
}
export function mappedWorkRows(records:string[][],mapping:Record<TransferField,number>,defaultOwner:string):TransferRow[] {
  const get=(row:string[],key:TransferField)=>(row[mapping[key]]||'').trim();
  return records.map(row=>({title:get(row,'title'),owner:get(row,'owner')||defaultOwner,priority:get(row,'priority')||'Normal',status:get(row,'status')||'To do',dueDate:get(row,'dueDate')||null,startDate:get(row,'startDate')||null,estimateMinutes:get(row,'estimateMinutes')?Number(get(row,'estimateMinutes')):null,description:get(row,'description'),labels:normalizeTaskLabels(get(row,'labels').split(/[;|]/).filter(Boolean)),taskType:(get(row,'taskType')||'Task') as 'Task'|'Request'}));
}
