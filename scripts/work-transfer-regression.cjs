const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict');
function load(file,mocks={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports,Date,require:id=>mocks[id]||require(id)});return exports;}
const work=load('lib/work-items.ts'),csv=load('lib/work-transfer.ts',{'./work-items':work});
const parsed=csv.parseWorkCsv('\uFEFFSummary,Notes,Labels\r\n"Review, handover","Line one\nLine ""two""",release;customer\r\n');
assert.equal(parsed.records[0][0],'Review, handover');assert.equal(parsed.records[0][1],'Line one\nLine "two"');
const rows=csv.mappedWorkRows(parsed.records,csv.suggestWorkMapping(parsed.headers),'Alex');assert.equal(csv.validateTransferRows(rows),null);assert.equal(rows[0].owner,'Alex');assert.deepEqual(Array.from(rows[0].labels),['release','customer']);
for(const text of ['Title,title\na,b','Title,Owner\nOnly title','Title\n"unclosed','Title\n"closed"text','Title\n"a""','Title\n'+('x'.repeat(10001))])assert.throws(()=>csv.parseWorkCsv(text));
assert.throws(()=>csv.parseWorkCsv('Title\n'+Array(201).fill('Work').join('\n')));
const valid={...rows[0],estimateMinutes:0};assert.equal(csv.validateTransferRows([valid]),null);
assert.match(csv.validateTransferRows([{...valid,taskType:'Story'}]),/Tasks or Requests/);
assert.match(csv.validateTransferRows([{...valid,dueDate:'2026-02-30'}]),/valid due date/);
assert.match(csv.validateTransferRows([{...valid,estimateMinutes:1.5}]),/estimate/);
assert.match(csv.validateTransferRows([{...valid,startDate:'2026-12-10',dueDate:'2026-12-09'}]),/Start date/);
assert.match(csv.validateTransferRows([{...valid,owner:''}]),/assignee/);
assert.match(csv.validateTransferRows([{...valid,subtasks:[]}]),/unsupported/);
assert.match(csv.validateTransferRows([]),/1–200/);
console.log('PASS: quoted and multiline CSV, escaped quotes, BOM, mapping, aliases, row limits, malformed input, date and estimate validation, parent-type restrictions and unsupported fields');
