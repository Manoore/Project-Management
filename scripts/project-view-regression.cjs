const ts = require('typescript'), fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const output = {};
const constants = {workItemTypes:['Epic','Story','Task','Request'], taskStatuses: ['To do', 'In progress', 'Review', 'Done'], taskPriorities: ['Low', 'Normal', 'High', 'Urgent'] };
const planning = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/work-planning.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:planning,require});
const mocks = { './work-import':{}, '@/lib/work-planning':planning,'./hierarchy-guide':{},'./project-hierarchy':{}, './platform-ui':{}, './recurrence-panel':{}, './notification-center':{}, './project-tools':{}, './bulk-work-controls':{}, './delivery-tools.module.css':{}, '@/lib/work-items': constants, './task-dialog': {}, './cycle-panel': {}, './project-workspace.module.css': {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/project-workspace.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: output, require:id=>id==='@/lib/route-access'?{secureRoute:handler=>handler}:id==='@/lib/automation-dispatch'?{dispatchAutomations:async()=>{}}:mocks[id] ?? require(id) });
const { filterProjectWork, normalizeProjectView } = output;
const defaults = normalizeProjectView(null);
const task = (overrides) => ({ id: 1, projectId: 10, projectName: 'Delivery', title: 'Plan launch', description: '', priority: 'Normal', status: 'To do', completed: false, owner: 'Alex', dueDate: null, labels: [], cycleId: null, ...overrides });
const items = [
  task({ id: 1, title: 'Write launch notes', labels: ['release'], dueDate: '2026-12-06', priority: 'High', cycleId: 7 }),
  task({ id: 2, title: 'Check accessibility', description: 'Keyboard navigation review', labels: ['quality'], dueDate: '2026-12-03', priority: 'Urgent', owner: 'Riya', status: 'Review' }),
  task({ id: 3, title: 'Close old follow-up', completed: true, status: 'In progress' }),
  task({ id: 4, projectId: 11, title: 'Other project with the same name' }),
];
const project = { id: 10, name: 'Delivery' };
const ids = filters => Array.from(filterProjectWork(items, project, { ...defaults, ...filters }), item => item.id);
assert.deepEqual(ids({}), [2, 1, 3], 'Date ordering must put undated tasks last and exclude a same-name different project');
assert.deepEqual(ids({ search: 'PF-1' }), [1], 'Work IDs should be searchable');
assert.deepEqual(ids({ search: 'keyboard' }), [2], 'Descriptions should be searchable');
assert.deepEqual(ids({ label: 'release', owner: 'Alex', priority: 'High', cycleId: '7' }), [1], 'Filters must compose');
assert.deepEqual(ids({ cycleId: 'none', status: 'Review' }), [2]);
assert.deepEqual(ids({ status: 'Done' }), [3], 'Legacy completed tasks must appear only in Done');
assert.deepEqual(ids({ sort: 'priority' }), [2, 1, 3]);
assert.equal(items[0].id, 1, 'Sorting a view must not mutate the source list');
const saved = normalizeProjectView({ layout: 'list', search: 'release', owner: 'Alex', cycleId: '7', sort: 'priority' });
assert.equal(saved.layout, 'list'); assert.equal(saved.cycleId, '7'); assert.equal(saved.sort, 'priority');
const invalid = normalizeProjectView({ layout: 'bad', status: 'bad', priority: 'bad', sort: 'bad', cycleId: 'NaN' });
assert.equal(invalid.layout, 'board'); assert.equal(invalid.status, 'bad', 'An unavailable saved status must stay explicit rather than masquerading as All statuses'); assert.equal(invalid.priority, ''); assert.equal(invalid.sort, 'due'); assert.equal(invalid.cycleId, '');
console.log('PASS: project isolation, Board/List filters, IDs and description search, cycle/owner/priority/label composition, sorting, saved-view normalization, completed-task consistency');


assert.deepEqual(Array.from(filterProjectWork([task({id:8,taskType:'Epic'}),task({id:9,taskType:'Story',epicId:8}),task({id:10,taskType:'Task'})],project,{...defaults,epicId:'8'}),x=>x.id),[8,9]);
assert.deepEqual(Array.from(filterProjectWork([task({id:8,taskType:'Epic'}),task({id:9,taskType:'Story',epicId:8})],project,{...defaults,taskType:'Story'}),x=>x.id),[9]);

const nested=[task({id:20,taskType:'Epic'}),task({id:21,taskType:'Story',epicId:20,rootEpicId:20}),task({id:22,taskType:'Task',storyId:21,rootEpicId:20}),task({id:23,taskType:'Task'})];
assert.deepEqual(Array.from(filterProjectWork(nested,project,{...defaults,epicId:'20'}),x=>x.id),[20,21,22]);
assert.deepEqual(Array.from(filterProjectWork(nested,project,{...defaults,storyId:'21'}),x=>x.id),[21,22]);
assert.equal(normalizeProjectView({layout:'tree',storyId:'21'}).layout,'tree');

const attentionItems=[task({id:40,dueDate:'2026-12-06',estimateMinutes:60,loggedMinutes:90}),task({id:41,dueDate:'2026-12-07',estimateMinutes:30}),task({id:42,dueDate:'2026-12-14'}),task({id:43,dueDate:'2026-12-15'}),task({id:44,taskType:'Epic',dueDate:'2026-12-01'}),task({id:45,status:'Done',dueDate:'2026-12-01'})];
const attentionIds=attention=>Array.from(filterProjectWork(attentionItems,project,{...defaults,attention},'2026-12-07'),x=>x.id);
assert.deepEqual(attentionIds('overdue'),[40]);
assert.deepEqual(attentionIds('dueSoon'),[41,42]);
assert.deepEqual(attentionIds('overEstimate'),[40]);
assert.equal(normalizeProjectView({attention:'overdue'}).attention,'overdue');
assert.equal(normalizeProjectView({attention:'unknown'}).attention,'');
