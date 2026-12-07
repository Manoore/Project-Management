// Uses only the disposable localhost database required by the test harness.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {pool,load,request,checked}=require('./postgres-test-harness.cjs');
function fresh(file,disabled=false){
  const full=path.resolve(file),exports={};
  const requireApp=id=>id==='@neondatabase/serverless'?{neon:()=>load('lib/db.ts').sql}:id.startsWith('@/')?load(id.slice(2)+'.ts'):id.startsWith('.')?load(path.resolve(path.dirname(full),id+'.ts')):require(id);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports,process:{env:{DATABASE_URL:process.env.PEOPLEFLOW_TEST_DATABASE_URL,ENABLE_DEMO_ADMIN:disabled?'false':'true'}},console,Request,URL,Buffer,require:requireApp},{filename:full});
  return exports;
}
(async()=>{
  const db=load('lib/db.ts');await db.ensureDatabase();
  const route=load('app/api/auth/session/route.ts'),identity=load('lib/auth.ts'),projects=load('app/api/projects/route.ts');
  const adminLogin=await route.POST(request('/api/auth/session',{email:'admin@pmp.com',password:'PeopleFlow!Demo2026'}));await checked(adminLogin,200);const adminCookie=adminLogin.headers.get('set-cookie').split(';')[0];
  const privateProject=await checked(await projects.POST(request('/api/projects',{name:`Demo isolation ${Date.now()}`},'POST',adminCookie)),201);
  const credentials=[['manager@pmp.com','Manager!Demo2026','manager'],['employee@pmp.com','Member!Demo2026','member']];
  for(const [email,password,role] of credentials){
    const response=await route.POST(request('/api/auth/session',{email,password}));await checked(response,200);
    const cookie=response.headers.get('set-cookie').split(';')[0],user=await identity.getCurrentUser(request('/api/profile',null,'GET',cookie));assert.equal(user.accessRole,role);
    assert.ok(!(await checked(await projects.GET(request('/api/projects',null,'GET',cookie)),200)).some(p=>p.id===privateProject.id),'Demo login must not grant access to an unshared project');
    await checked(await route.POST(request('/api/auth/session',{email,password:'Wrong-demo-password'})),401);
    await checked(await fresh('app/api/auth/session/route.ts',true).POST(request('/api/auth/session',{email,password})),403);
    await assert.rejects(fresh('lib/auth.ts',true).getCurrentUser(request('/api/profile',null,'GET',cookie)),/Demo account disabled/);
  }
  const before=(await pool.query("SELECT e.name,e.access_role,p.password_hash FROM employees e JOIN password_accounts p ON p.employee_name=e.name WHERE p.email='employee@pmp.com'")).rows[0];
  try{
    await pool.query("UPDATE employees SET access_role='viewer' WHERE name=$1",[before.name]);
    await pool.query("UPDATE password_accounts SET password_hash='customized-demo-hash' WHERE employee_name=$1",[before.name]);
    await pool.query("DELETE FROM peopleflow_schema WHERE version='2026-12-platform-v11-help-guidance'");
    await fresh('lib/db.ts').ensureDatabase();
    const after=(await pool.query('SELECT e.access_role,p.password_hash FROM employees e JOIN password_accounts p ON p.employee_name=e.name WHERE e.name=$1',[before.name])).rows[0];
    assert.equal(after.access_role,'viewer');assert.equal(after.password_hash,'customized-demo-hash');
    assert.equal(Number((await pool.query('SELECT COUNT(*) FROM employees WHERE name=$1',[before.name])).rows[0].count),1);
  }finally{
    await pool.query('UPDATE employees SET access_role=$2 WHERE name=$1',[before.name,before.access_role]);
    await pool.query('UPDATE password_accounts SET password_hash=$2 WHERE employee_name=$1',[before.name,before.password_hash]);
  }
  const email=`signup-${Date.now()}@example.test`,password='Signup-test-only-password';
  await checked(await route.POST(request('/api/auth/session',{mode:'signup',name:'Signup Test User',email,password,accessRole:'admin'})),200);
  const person=(await pool.query('SELECT e.display_name,e.access_role FROM employees e JOIN password_accounts p ON p.employee_name=e.name WHERE p.email=$1',[email])).rows[0];
  assert.equal(person.display_name,'Signup Test User');assert.equal(person.access_role,'member');
  await checked(await route.POST(request('/api/auth/session',{mode:'signup',name:'Duplicate',email,password})),409);
  console.log('PASS actual PostgreSQL: manager/member demo login, wrong-password rejection, project isolation, disabled login/session rejection, seed idempotency without password/role reset, and member-only signup with saved display name');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>pool.end());
