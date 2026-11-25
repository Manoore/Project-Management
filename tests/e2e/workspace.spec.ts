import {test,expect,type Page} from '@playwright/test';
const origin='http://localhost:3150';
const unique=(name:string)=>`${name} ${Date.now()}-${Math.random().toString(16).slice(2,7)}`;
async function post(page:Page,path:string,data:unknown,method='POST'){const response=await page.request.fetch(path,{method,data,headers:{origin}});expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function navigate(page:Page,name:RegExp){await page.getByRole('navigation').getByRole('button',{name}).click();}
test.beforeEach(async({page})=>{await page.goto('/signin');await page.getByLabel('Email address',{exact:true}).fill('admin@pmp.com');await page.getByLabel('Password',{exact:true}).fill('PeopleFlow!Demo2026');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/workspace/);await expect(page.getByRole('button',{name:'Log out',exact:true})).toBeVisible();});
test('project work, estimates, and recurring schedules persist',async({page})=>{const name=unique('E2E delivery'),task=unique('Acceptance review');await navigate(page,/Projects/);await page.getByRole('button',{name:'＋ New project',exact:true}).click();await page.getByLabel('Project name',{exact:true}).fill(name);await page.getByRole('button',{name:'Create project',exact:true}).click();await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();const epic=await post(page,'/api/tasks',{title:unique('E2E epic'),projectName:name,taskType:'Epic'});const story=await post(page,'/api/tasks',{title:unique('E2E story'),projectName:name,taskType:'Story',epicId:epic.id});await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.getByRole('combobox',{name:'Parent story',exact:true}).selectOption(String(story.id));await page.getByLabel('New work item',{exact:true}).fill(task);const due=new Date().toISOString().slice(0,10);await page.getByLabel('Due date',{exact:true}).fill(due);await page.getByRole('button',{name:'＋ Add work',exact:true}).click();await page.getByRole('button',{name:task,exact:true}).click();await expect(page.getByRole('dialog',{name:'Work item details',exact:true}).getByLabel('Due date',{exact:true})).toHaveValue(due);await page.getByLabel('Estimated effort (minutes)',{exact:false}).fill('90');await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.getByText('Task changes saved.',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Close',exact:true}).click();await page.getByRole('tab',{name:'Recurring work',exact:true}).click();await page.getByLabel('Recurring work title',{exact:true}).fill(unique('Weekly project review'));await page.getByRole('button',{name:'Create recurring schedule',exact:true}).click();await expect(page.getByText(/Schedule saved. Next occurrence/)).toBeVisible();await page.getByRole('button',{name:'Pause schedule',exact:true}).click();await expect(page.getByRole('button',{name:'Resume schedule',exact:true})).toBeVisible();await page.reload();await navigate(page,/Projects/);await page.getByRole('button',{name:new RegExp(name)}).click();await page.getByRole('tab',{name:'Recurring work',exact:true}).click();await expect(page.getByRole('button',{name:'Resume schedule',exact:true})).toBeVisible();});
test('structured intake routes work and triage closes its task',async({page})=>{const project=await post(page,'/api/projects',{name:unique('Request project')}),form=unique('Service request');await navigate(page,/Request intake/);await page.getByRole('button',{name:'＋ Create request form',exact:true}).click();await page.getByLabel('Form name',{exact:true}).fill(form);await page.getByRole('combobox',{name:'Routing project',exact:true}).selectOption(String(project.id));await page.getByRole('combobox',{name:'Routing owner',exact:true}).selectOption(project.owner);await page.getByRole('button',{name:'Create form',exact:true}).click();await page.getByRole('combobox',{name:'Request form',exact:true}).selectOption({label:`${form} · ${project.name}`});await page.getByLabel('What do you need?',{exact:false}).fill('A clear customer handover');await page.getByRole('button',{name:'Submit request',exact:true}).click();const article=page.locator('article').filter({has:page.getByRole('heading',{name:form,exact:true})});await expect(article).toBeVisible();await article.getByRole('combobox',{name:/Request status/}).selectOption('Closed');await expect(article.getByRole('combobox',{name:/Request status/})).toHaveValue('Closed');await article.getByRole('button',{name:/Open PF-/}).click();await expect(page.getByRole('dialog',{name:'Work item details',exact:true}).getByRole('combobox',{name:'Status',exact:true})).toHaveValue(/Done|\d+/);await page.getByRole('button',{name:'Close',exact:true}).click();});
test('a template launches work and a rule executes after a task event',async({page})=>{const project=await post(page,'/api/projects',{name:unique('Rules project')}),name=unique('Accept reviews');await navigate(page,/Admin & automations/);await page.getByLabel('Rule name',{exact:true}).fill(name);await page.getByRole('combobox',{name:'Automation project',exact:true}).selectOption(String(project.id));await page.getByRole('combobox',{name:'Only when status is',exact:true}).selectOption('Review');await page.getByRole('combobox',{name:'Change status to',exact:true}).selectOption('Done');await page.getByRole('button',{name:'Create automation',exact:true}).click();const task=await post(page,'/api/tasks',{title:'Review acceptance',projectName:project.name});const updated=await post(page,'/api/tasks',{id:task.id,status:'Review'},'PATCH');expect(updated.completed).toBe(true);await page.getByRole('button',{name:'Refresh rules',exact:true}).click();await expect(page.getByRole('cell',{name:'succeeded',exact:false}).first()).toBeVisible();await page.getByRole('tab',{name:'Project templates',exact:true}).click();const templateName=unique('Release checklist');await page.getByLabel('Template name',{exact:true}).fill(templateName);await page.getByLabel('Template task title 1',{exact:true}).fill('Confirm launch readiness');await page.getByRole('button',{name:'Create template',exact:true}).click();const card=page.locator('article').filter({has:page.getByRole('heading',{name:templateName,exact:true})});await card.getByRole('button',{name:'Create project from template',exact:true}).click();const launchedName=unique('Launched from template');await page.getByLabel('New project name',{exact:true}).fill(launchedName);await page.getByRole('button',{name:'Create project',exact:true}).click();const data=await(await page.request.get('/api/projects')).json();expect(data.some((p:any)=>p.name===launchedName)).toBe(true);});
test('goals, roadmap, and capacity use saved records',async({page})=>{const project=await post(page,'/api/projects',{name:unique('Planning project')});await navigate(page,/Goals & roadmap/);await page.getByRole('button',{name:'＋ New goal',exact:true}).click();const title=unique('Improve delivery');await page.getByLabel('Planning title',{exact:true}).fill(title);await page.getByLabel(project.name,{exact:true}).check();await page.getByRole('button',{name:'Save goal',exact:true}).click();await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();await page.getByRole('button',{name:'＋ New milestone',exact:true}).click();await page.getByLabel('Planning title',{exact:true}).fill(unique('Delivery checkpoint'));await page.getByRole('combobox',{name:'Planning project',exact:true}).selectOption(project.name);await page.getByRole('combobox',{name:'Planning owner',exact:true}).selectOption(project.owner);await page.getByRole('button',{name:'Save milestone',exact:true}).click();await expect(page.getByText('Planning item saved',{exact:true})).toBeVisible();await navigate(page,/Capacity planning/);await expect(page.getByRole('heading',{name:'Weekly capacity',exact:true})).toBeVisible();const profile=await(await page.request.get('/api/profile')).json();const hours=page.getByRole('spinbutton',{name:`Available hours for ${profile.displayName}`,exact:true});await hours.fill('32');await hours.locator('xpath=ancestor::form').getByRole('button',{name:'Save availability',exact:true}).click();await expect(page.getByText('Weekly availability saved',{exact:true})).toBeVisible();});
test('recovery page and logout preserve the sign-in boundary',async({page})=>{await page.getByRole('button',{name:'Log out',exact:true}).click();await expect(page).toHaveURL(/signin/);await page.goto('/workspace');await expect(page).toHaveURL(/signin/);await page.getByRole('link',{name:'Forgot your password?',exact:true}).click();await page.getByLabel('Account email',{exact:true}).fill('unknown-synthetic@example.test');await page.getByRole('button',{name:'Request reset link',exact:true}).click();await expect(page.getByText(/If an active account exists and email is configured/)).toBeVisible();});

test('account search, team confirmation, and mobile settings remain usable',async({page})=>{
  await navigate(page,/Admin & automations/);
  await page.getByRole('tab',{name:'Accounts & invitations',exact:true}).click();
  await page.getByRole('searchbox',{name:'Search accounts',exact:true}).fill('admin@pmp.com');
  const profile=await(await page.request.get('/api/profile')).json();
  const team=page.getByRole('combobox',{name:`Team for ${profile.displayName}`,exact:true});
  await expect(team).toBeVisible();
  const initial=await team.inputValue();
  await team.selectOption(initial==='Unassigned'?'Product':'Unassigned');
  await expect(page.getByRole('heading',{name:'Change this person’s team?',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(team).toHaveValue(initial);
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('tab',{name:'Notification settings',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Notification delivery',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByLabel('Notification time zone',{exact:true})).toBeVisible();
});

test('epics, stories, and assigned subtasks lead to the assignee inbox',async({page})=>{
  const project=await post(page,'/api/projects',{name:unique('Hierarchy browser project')});
  await post(page,'/api/members',{projectName:project.name,employeeName:'PeopleFlow Demo Employee'});
  await navigate(page,/Projects/);
  await page.getByRole('button',{name:new RegExp(project.name)}).click();
  const create=page.locator('form').filter({has:page.getByLabel('New work item',{exact:true})});
  const epicTitle=unique('Improve onboarding'),storyTitle=unique('Complete first-day checklist'),subtaskTitle=unique('Verify welcome instructions');
  await create.getByLabel('New work item',{exact:true}).fill(epicTitle);
  await create.getByRole('combobox',{name:'Work type',exact:true}).selectOption('Epic');
  await create.getByRole('button',{name:'＋ Add work',exact:true}).click();
  await expect(page.getByRole('button',{name:epicTitle,exact:true})).toBeVisible();
  const items=await(await page.request.get(`/api/tasks?projectId=${project.id}`)).json(),epic=items.find((t:any)=>t.title===epicTitle);
  await create.getByLabel('New work item',{exact:true}).fill(storyTitle);
  await create.getByRole('combobox',{name:'Work type',exact:true}).selectOption('Story');
  await create.getByRole('combobox',{name:'Parent epic',exact:true}).selectOption(String(epic.id));
  await create.getByRole('combobox',{name:'Assigned to',exact:true}).selectOption('PeopleFlow Demo Employee');
  await create.getByRole('button',{name:'＋ Add work',exact:true}).click();
  await expect(page.getByRole('button',{name:storyTitle,exact:true})).toBeVisible();
  const afterStory=await(await page.request.get(`/api/tasks?projectId=${project.id}`)).json(),story=afterStory.find((t:any)=>t.title===storyTitle),taskTitle=unique('Build welcome checklist');
  await create.getByLabel('New work item',{exact:true}).fill(taskTitle);
  await create.getByRole('combobox',{name:'Work type',exact:true}).selectOption('Task');
  await create.getByRole('combobox',{name:'Parent story',exact:true}).selectOption(String(story.id));
  await create.getByRole('button',{name:'＋ Add work',exact:true}).click();
  const card=page.getByRole('article').filter({has:page.getByRole('button',{name:taskTitle,exact:true})});
  await card.getByRole('button',{name:/Add subtask to PF-/}).click();
  const dialog=page.getByRole('dialog',{name:'Work item details',exact:true});
  await dialog.getByLabel('New subtask',{exact:true}).fill(subtaskTitle);
  await dialog.getByRole('button',{name:'＋ Add subtask',exact:true}).click();
  await expect(dialog.getByRole('checkbox',{name:subtaskTitle,exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Log out',exact:true}).click();
  await page.getByLabel('Email address',{exact:true}).fill('employee@pmp.com');
  await page.getByLabel('Password',{exact:true}).fill('Member!Demo2026');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:/^Notifications/}).click();
  await page.getByRole('article').filter({hasText:subtaskTitle}).getByRole('button',{name:'Open subtask',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Work item details',exact:true}).getByRole('checkbox',{name:subtaskTitle,exact:true})).toBeVisible();
  const assignedDialog=page.getByRole('dialog',{name:'Work item details',exact:true});
  await assignedDialog.getByRole('combobox',{name:'Log time against',exact:true}).selectOption({label:`Subtask: ${subtaskTitle}`});
  await assignedDialog.getByRole('spinbutton',{name:'Hours worked',exact:true}).fill('1');
  await assignedDialog.getByRole('spinbutton',{name:'Additional minutes',exact:true}).fill('30');
  await assignedDialog.getByLabel('Work notes',{exact:true}).fill('Reviewed the welcome instructions');
  await assignedDialog.getByRole('button',{name:'Log worked time',exact:true}).click();
  await expect(assignedDialog.getByText('Worked time saved',{exact:true})).toBeVisible();
  await expect(assignedDialog.getByText('1h 30m worked',{exact:true})).toBeVisible();
});

