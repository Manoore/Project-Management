const FILTER_KEY = 'loomwork.filters';
import { expect, test, type Page } from '@playwright/test';

const stamp = Date.now();

async function signUp(page: Page, name: string, email: string) {
  await page.goto('/signup');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Create account' }).click();
  // New people land on My projects
  await page.waitForURL('/projects');
  await expect(page.getByRole('heading', { name: 'My projects' })).toBeVisible();
  await page.goto('/');
}

test('sign up lands on My work with a sample board', async ({ page }) => {
  await signUp(page, 'Ada Owner', `ada-${stamp}@example.com`);
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Ada/ })).toBeVisible();
  await expect(page.locator('.ws-items a', { hasText: 'Product launch' })).toBeVisible();
  // Dashboards and Ideas start turned off for everyone; an admin turns them back on
  await expect(page.getByRole('link', { name: 'Dashboards' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ideas' })).toHaveCount(0);
  await page.goto('/ideas');
  await expect(page.getByText('Ideas is turned off for now.')).toBeVisible();
  await page.getByRole('link', { name: 'Admin' }).click();
  await page.getByRole('button', { name: 'Roles', exact: true }).click();
  await page.getByLabel('Show Dashboards').click();
  await expect(page.getByLabel('Show Dashboards')).toBeChecked();
  await page.getByLabel('Show Ideas').click();
  await expect(page.getByLabel('Show Ideas')).toBeChecked();
  await expect(page.getByRole('link', { name: 'Ideas' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Dashboards' })).toBeVisible();
  // Help & questions: topics, answers that open, and search
  await page.getByRole('link', { name: 'Help & questions' }).click();
  await expect(page.getByRole('heading', { name: 'Help & questions' })).toBeVisible();
  await page.getByText('What is a department?').click();
  await expect(page.getByText('A folder in the sidebar that groups the projects')).toBeVisible();
  await page.getByLabel('Search help').fill('reaches');
  await expect(page.locator('.help-item summary', { hasText: 'What does "Reaches" on a project mean?' })).toBeVisible();
  await expect(page.locator('.help-item summary', { hasText: 'What is a department?' })).toHaveCount(0);
});

test('board table: add, edit, automate, add column, switch views', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');
  await page.locator('.ws-items a', { hasText: 'Product launch' }).click();
  await expect(page.locator('.grid-row.item').first()).toBeVisible();

  // Add an item to the first group
  const add = page.getByLabel('Add task').first();
  await add.fill('Record demo video');
  await add.press('Enter');
  const row = page.locator('.grid-row.item', { hasText: 'Record demo video' });
  await expect(row).toBeVisible();

  // The Task column is dragged wider, remembered, and double-clicked to show full names and back
  const edge = page.getByRole('separator', { name: 'Resize the Task column' }).first();
  const nameWidth = async () => (await row.locator('.cell.name').boundingBox())!.width;
  const start = await nameWidth();
  const grip = (await edge.boundingBox())!;
  await page.mouse.move(grip.x + 5, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x + 125, grip.y + 10, { steps: 4 });
  await page.mouse.up();
  await expect.poll(nameWidth).toBeCloseTo(start + 120, -1);
  await page.reload();
  await expect.poll(nameWidth).toBeCloseTo(start + 120, -1);
  await edge.dblclick();
  await expect.poll(nameWidth).toBeCloseTo(start, -1);

  // Any other column drags too, without being picked up and moved
  const columnHeads = page.locator('.grid-row.head').first().locator('.col-head');
  const order = await columnHeads.allInnerTexts();
  const colEdge = columnHeads.nth(1).getByRole('separator');
  const colWidth = async () => (await columnHeads.nth(1).boundingBox())!.width;
  const colStart = await colWidth();
  const dragEdge = async (by: number) => {
    const at = (await colEdge.boundingBox())!;
    const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok());
    await page.mouse.move(at.x + 5, at.y + 10);
    await page.mouse.down();
    await page.mouse.move(at.x + 5 + by, at.y + 10, { steps: 4 });
    await page.mouse.up();
    await saved;
  };
  await dragEdge(60);
  await page.reload();
  await expect.poll(colWidth).toBeCloseTo(colStart + 60, -1);
  expect(await columnHeads.allInnerTexts()).toEqual(order);
  await dragEdge(-60);
  await expect.poll(colWidth).toBeCloseTo(colStart, -1);

  // Setting Status to Done runs the sample automation that moves it to Completed
  await row.locator('.cell-status').first().click();
  await page.locator('.label-picker .pick', { hasText: 'Done' }).click();
  // Finishing a task asks once for the hours it really took
  await page.getByRole('dialog').getByLabel('Actual hours').fill('3');
  await page.getByRole('button', { name: 'Save hours' }).click();
  await expect(page.locator('.modal')).toHaveCount(0);
  await expect(page.locator('.group', { hasText: 'Completed' }).locator('.grid-row.item', { hasText: 'Record demo video' })).toBeVisible();

  // Updates in the item panel
  await page.locator('.grid-row.item', { hasText: 'Record demo video' }).getByLabel('Open Record demo video').click();
  await page.getByPlaceholder(/Write an update/).fill('Script approved');
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.locator('.update', { hasText: 'Script approved' })).toBeVisible();
  await page.getByRole('tab', { name: 'Activity log' }).or(page.locator('.item-panel .tab', { hasText: 'Activity log' })).first().click();
  await expect(page.locator('.activity li', { hasText: 'Automation updated this task' })).toBeVisible();
  await page.getByLabel('Close panel').click();

  // Linked steps: a task can wait on another; the table shows it until that one is done
  await page.getByLabel('Open Set up analytics events').click();
  await page.locator('.item-panel .tab', { hasText: 'Details' }).click();
  await page.getByLabel('Add a step this waits on').selectOption({ label: 'Finalize launch messaging' });
  await expect(page.locator('.dep-list li', { hasText: 'Finalize launch messaging' })).toContainText('Not done yet');
  await page.getByLabel('Close panel').click();
  const waits = page.getByRole('button', { name: 'Set up analytics events waits on 1 step' });
  await expect(waits).toBeVisible();
  await waits.click();
  await expect(page.locator('.dep-list li', { hasText: 'Finalize launch messaging' })).toBeVisible();
  await page.getByLabel('Close panel').click();
  const finalize = page.locator('.grid-row.item', { hasText: 'Finalize launch messaging' });
  await finalize.locator('.cell-status').first().click();
  await page.locator('.label-picker .pick', { hasText: 'Done' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(waits).toHaveCount(0);

  // Add a numbers column
  await page.getByLabel('Add column').first().click();
  await page.locator('.type-menu button', { hasText: 'Numbers' }).click();
  await expect(page.locator('.grid-row.head').first().locator('.col-head', { hasText: 'Numbers' })).toBeVisible();

  // The sample project reaches no clinics, so it has no Rollout tab
  await expect(page.getByRole('tab', { name: 'Rollout' })).toHaveCount(0);

  // Drag a column header to move the column
  const heads = page.locator('.grid-row.head').first().locator('.col-head');
  await expect(heads.first()).toContainText('Owner');
  await heads.filter({ hasText: 'Status' }).dragTo(heads.first());
  await expect(heads.first()).toContainText('Status');
  await expect(heads.nth(1)).toContainText('Owner');

  // Other views render
  await page.getByRole('tab', { name: 'Kanban' }).click();
  await expect(page.locator('.lane', { hasText: 'Done' }).locator('.card', { hasText: 'Record demo video' })).toBeVisible();
  await page.getByRole('tab', { name: 'Calendar' }).click();
  await expect(page.locator('.calendar')).toBeVisible();
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await expect(page.locator('.gantt-bar').first()).toBeVisible();
  const names = page.locator('.gantt-names');
  await page.getByRole('separator', { name: 'Resize task names' }).press('ArrowRight');
  await expect.poll(async () => (await names.boundingBox())!.width).toBeCloseTo(260, -1);

  // Board data survives a reload
  await page.reload();
  await page.getByRole('tab', { name: 'Table' }).click();
  await expect(page.locator('.grid-row.item', { hasText: 'Record demo video' })).toBeVisible();
});

test('kanban drag changes status', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');
  await page.locator('.ws-items a', { hasText: 'Product launch' }).click();
  await page.getByRole('tab', { name: 'Kanban' }).click();
  const card = page.locator('.card', { hasText: 'Plan webinar' });
  await card.dragTo(page.locator('.lane', { hasText: 'In progress' }).locator('.lane-body'));
  await expect(page.locator('.lane', { hasText: 'In progress' }).locator('.card', { hasText: 'Plan webinar' })).toBeVisible();
});

test('assigning another person notifies them, and dashboards summarize boards', async ({ browser }) => {
  const other = await browser.newPage();
  await signUp(other, 'Ben Teammate', `ben-${stamp}@example.com`);

  const page = await browser.newPage();
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');
  await page.locator('.ws-items a', { hasText: 'Product launch' }).click();
  const row = page.locator('.grid-row.item', { hasText: 'Partner outreach list' });
  await row.locator('.cell-person').click();
  await page.locator('.person-picker button', { hasText: 'Ben Teammate' }).click();
  await page.keyboard.press('Escape');
  await expect(row.locator('.avatar[title="Ben Teammate"]')).toBeVisible();

  await other.reload();
  await expect(other.locator('.side-link .badge')).toHaveText('1');
  await other.locator('.side-link', { hasText: 'Notifications' }).click();
  await expect(other.locator('.inbox li', { hasText: 'assigned you to "Partner outreach list"' })).toBeVisible();
  await expect(other.locator('.mw-name', { hasText: 'Partner outreach list' })).toBeVisible();

  await page.locator('.ws-items a', { hasText: 'Launch overview' }).click();
  await expect(page.locator('.widget', { hasText: 'Overall progress' })).toBeVisible();
  await expect(page.locator('.widget', { hasText: 'Workload' }).locator('.wl-row', { hasText: 'Ben Teammate' })).toBeVisible();
});

test('admin page, clickable dashboard reports, and ideas to projects', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  // Admin: Ada is the first account, so she is an admin and can make Ben a viewer
  await page.getByRole('link', { name: 'Admin' }).click();
  await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible();
  await page.getByLabel('Role for Ben Teammate').selectOption('viewer');
  await expect(page.locator('.toast', { hasText: 'Ben Teammate is now a viewer' })).toBeVisible();
  await page.getByRole('button', { name: 'Automation rules' }).click();
  await expect(page.locator('.recipes li').first()).toContainText('When Status changes to Done');
  // Admins add rules from here: pick a board, and its automation builder opens
  await page.getByLabel('Project for the new rule').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Add rule' }).click();
  await expect(page.locator('.modal h2', { hasText: 'Automations' })).toBeVisible();
  await page.locator('.modal').getByLabel('Close').click();

  // Roles & features: a view-only role without Scorecards, given to Ben
  await page.getByRole('button', { name: 'Roles', exact: true }).click();
  // A role of your own can't be called Admin, so there is only ever one Admin to pick
  await page.getByLabel('New role name').fill('admin');
  await page.getByRole('button', { name: 'Add role' }).click();
  await expect(page.getByText('Pick another name for your own role.')).toBeVisible();
  await expect(page.locator('.roles-table .inline-text', { hasText: /^admin$/i })).toHaveCount(0);
  await page.getByLabel('New role name').fill('Clinic manager');
  await page.getByRole('button', { name: 'Add role' }).click();
  await page.getByLabel('Edit level for Clinic manager').selectOption('viewer');
  await expect(page.locator('.toast', { hasText: 'Role saved' }).first()).toBeVisible();
  await page.getByLabel('Clinic manager can open Scorecards & reviews').uncheck();
  await expect(page.getByLabel('Clinic manager can open Scorecards & reviews')).not.toBeChecked();
  await page.getByLabel('Clinic manager can open Ideas').uncheck();
  await expect(page.getByLabel('Clinic manager can open Ideas')).not.toBeChecked();
  // Clinic managers see only their own org on Company view and Workload
  await page.getByLabel('Clinic manager can open All projects, not just their org').uncheck();
  await expect(page.getByLabel('Clinic manager can open All projects, not just their org')).not.toBeChecked();
  await page.getByRole('button', { name: 'Members' }).click();
  await page.getByLabel('Role for Ben Teammate').selectOption({ label: 'Clinic manager' });
  await expect(page.locator('.toast', { hasText: 'Ben Teammate is now Clinic manager' })).toBeVisible();

  // Dashboard numbers and charts open the items behind them
  await page.locator('.ws-items a', { hasText: 'Launch overview' }).click();
  await page.locator('.widget', { hasText: 'Items by priority' }).getByRole('button', { name: /^High:/ }).click();
  await expect(page.locator('.modal')).toContainText('Items by priority: High');
  await page.locator('.modal .drill-list a').first().click();
  await expect(page.locator('.item-panel')).toBeVisible();
  await page.getByLabel('Close panel').click();

  // Ideas: add one, then turn it into a project board
  await page.getByRole('link', { name: 'Ideas' }).click();
  await page.getByRole('button', { name: 'New idea' }).click();
  await page.getByPlaceholder("What's the idea?").fill('Customer portal');
  await page.getByPlaceholder('Add a field, e.g. Budget estimate').fill('Budget estimate');
  await page.getByRole('button', { name: 'Add field' }).click();
  await page.locator('.idea-form label', { hasText: 'Budget estimate' }).locator('textarea').fill('$20k');
  await page.getByRole('button', { name: 'Add idea' }).click();
  await page.locator('.idea-card', { hasText: 'Customer portal' }).click();
  await page.getByRole('button', { name: 'Make it a project' }).click();
  await page.waitForURL(/\/boards\/\d+/);
  await expect(page.locator('.board-head h1')).toContainText('Customer portal');
  await expect(page.locator('.board-desc')).toContainText('Budget estimate: $20k');
  await page.getByRole('link', { name: 'Ideas' }).click();
  await expect(page.locator('.idea-card', { hasText: 'Customer portal' })).toContainText('Now a project');
});

test('project overview, company view and my week', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  // The admin's lists have departments and no company goals
  await page.goto('/admin?tab=lists');
  await expect(page.getByLabel('New departments')).toBeVisible();
  await expect(page.getByLabel('New company goals')).toHaveCount(0);

  // Project overview: details, health worked out from tasks, and a success measure
  await page.locator('.ws-items a', { hasText: 'Product launch' }).click();
  await page.getByRole('tab', { name: 'Overview' }).click();
  await expect(page.locator('.ov-health .health-pill')).toBeVisible();
  await expect(page.locator('.ov-stat', { hasText: 'Hours planned' })).toBeVisible();
  // Department is a dropdown from the admin's list, and there is no company goal
  await expect(page.locator('.ov-card label', { hasText: 'Company goal' })).toHaveCount(0);
  await expect(page.locator('.ov-card label', { hasText: 'Department' }).locator('select')).toBeVisible();
  // Phases: rename one in place, add another, and open a phase's tasks
  const phases = page.locator('.ov-phases li');
  const before = await phases.count();
  await page.getByRole('button', { name: 'Add phase' }).click();
  await expect(phases).toHaveCount(before + 1);
  await expect(phases.last()).toContainText('New phase');
  await phases.last().getByText('New phase').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Wrap-up');
  await page.keyboard.press('Enter');
  await expect(phases.last()).toContainText('Wrap-up');
  await phases.last().getByRole('button', { name: /Open tasks in/ }).click();
  await expect(page.locator('.group', { hasText: 'Wrap-up' })).toBeVisible();
  await expect(page.locator('.focus-chip')).toContainText('Phase: Wrap-up');
  await expect(page.locator('.group')).toHaveCount(1);
  await page.getByRole('button', { name: 'Show all tasks' }).click();
  await expect(page.locator('.focus-chip')).toHaveCount(0);
  expect(await page.locator('.group').count()).toBeGreaterThan(1);
  await page.getByRole('tab', { name: 'Overview' }).click();
  await expect(page.getByRole('button', { name: 'Delete project' })).toBeVisible();
  await page.getByRole('button', { name: 'Add measure' }).click();
  await page.getByLabel('What you will measure').fill('Clinics at standard');
  await page.getByLabel('Goal', { exact: true }).fill('90%');
  await page.getByLabel('Where it is now').fill('69%');
  await page.getByRole('button', { name: 'Save measure' }).click();
  await expect(page.locator('.ov-card tr', { hasText: 'Clinics at standard' })).toContainText('69%');
  await page.reload();
  await expect(page.locator('.ov-card tr', { hasText: 'Clinics at standard' })).toBeVisible();

  // Company view groups the project under the people on it, and its counts filter the list
  await page.getByRole('link', { name: 'Company view' }).click();
  // By default projects sit under their workspace, like the sidebar
  await expect(page.locator('.co-goal', { has: page.locator('h2', { hasText: 'General' }) }).locator('.co-name', { hasText: 'Product launch' })).toBeVisible();
  await page.getByRole('group', { name: 'Group projects by' }).getByRole('button', { name: 'Individual' }).click();
  const goalBox = page.locator('.co-goal', { has: page.locator('h2', { hasText: 'Ada Owner' }) });
  await expect(goalBox.locator('.co-name', { hasText: 'Product launch' })).toBeVisible();
  await expect(goalBox).toContainText('Sign-ups in launch month');
  await expect(goalBox).toContainText('+1 more');
  await expect(page.locator('.co-attention')).toContainText('Stuck');
  await page.locator('.co-stat', { hasText: 'Tasks stuck' }).click();
  await expect(page.locator('.co-filter')).toContainText('Projects with stuck tasks');
  await goalBox.locator('.co-name', { hasText: 'Product launch' }).click();
  await expect(page.locator('.ov-card', { hasText: 'Success measures' })).toBeVisible();
  // A measure can count the project's own tasks instead of being typed in
  await page.getByRole('button', { name: 'Add measure' }).click();
  const add = page.getByRole('dialog', { name: 'Add success measure' });
  await add.getByLabel('What you will measure').fill('Launch tasks finished');
  await add.getByLabel('Where the number comes from').selectOption('tasks_done');
  await add.getByRole('button', { name: 'Save measure' }).click();
  await expect(page.locator('.ov-card tr', { hasText: 'Launch tasks finished' })).toContainText(/\d+%Auto/);

  // My tasks: mark a task done, and flag one as stuck with a note
  await page.getByRole('link', { name: 'My tasks' }).click();
  await page.getByRole('button', { name: 'Mark Set up analytics events done' }).click();
  await expect(page.getByRole('dialog', { name: 'How long did it take?' })).toContainText('planned at 10 hours');
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('button', { name: 'Mark Set up analytics events done' })).toHaveCount(0);
  await page.getByRole('button', { name: "I'm stuck on Plan webinar" }).click();
  await page.getByLabel('What do you need?').fill('Waiting on budget');
  await page.getByRole('button', { name: 'Mark stuck' }).click();
  await expect(page.locator('.mw-row', { hasText: 'Plan webinar' })).toContainText('Stuck');
  // Filter by status; a finished status shows its tasks without ticking "Show done tasks"
  const status = page.getByRole('group', { name: 'Filters' }).getByLabel('Status', { exact: true });
  await status.selectOption('Stuck');
  await expect(page.locator('.mw-row').filter({ hasNotText: 'Stuck' })).toHaveCount(0);
  await expect(page.locator('.mw-row', { hasText: 'Plan webinar' })).toBeVisible();
  await status.selectOption('Done');
  await expect(page.locator('.mw-row', { hasText: 'Plan webinar' })).toHaveCount(0);
  await expect(page.locator('.mw-row').first()).toContainText('Done');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.mw-row', { hasText: 'Plan webinar' })).toBeVisible();

  // All my tasks: tasks and subtasks, split into current, future and past
  const me = await (await page.request.get('/api/me')).json();
  const boardId = me.workspaces.flatMap((w: { boards: { id: number; name: string }[] }) => w.boards).find((b: { name: string }) => b.name === 'Product launch').id;
  const full = await (await page.request.get(`/api/boards/${boardId}`)).json();
  const col = (t: string) => full.board.columns.find((c: { type: string }) => c.type === t).id;
  const parent = full.items.find((i: { name: string }) => i.name === 'Plan webinar');
  const made = await page.request.post('/api/items', { data: { board_id: boardId, group_id: parent.group_id, parent_id: parent.id, name: 'Book the speakers', values: { [col('person')]: [me.user.id], [col('date')]: '2031-03-04' } } });
  expect(made.ok()).toBeTruthy();
  const loose = await page.request.post('/api/items', { data: { board_id: boardId, group_id: parent.group_id, parent_id: parent.id, name: 'Design the slides' } });
  // This week shows the subtasks under the task too
  await page.reload();
  await expect(page.locator('.mw-kids .kid', { hasText: 'Design the slides' })).toContainText('Nobody yet');
  await page.getByRole('link', { name: 'All my tasks' }).click();
  await expect(page.getByRole('heading', { name: 'All my tasks' })).toBeVisible();
  const rows = page.locator('.task-row');
  const when = page.getByRole('group', { name: 'When' });
  const filters = page.getByRole('group', { name: 'Filters' });
  const subtask = rows.filter({ hasText: 'Subtask of Plan webinar' });
  await expect(subtask).toHaveCount(1);
  await expect(subtask).toContainText('Book the speakers');
  // The task lists its subtasks with who has each one, and the list splits by whose subtasks they are
  const webinar = rows.filter({ hasText: '0 of 2 subtasks done' });
  await expect(webinar.locator('.kid', { hasText: 'Book the speakers' })).toContainText('You');
  await expect(webinar.locator('.kid', { hasText: 'Design the slides' })).toContainText('Nobody yet');
  await webinar.getByRole('button', { name: 'Subtasks of Plan webinar' }).click();
  await expect(webinar.locator('.kid')).toHaveCount(0);
  const split = page.getByRole('group', { name: 'Whose work' });
  await split.getByRole('button', { name: "Others' subtasks" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Design the slides');
  await split.getByRole('button', { name: 'Assigned to me' }).click();
  await when.getByRole('button', { name: 'Past' }).click();
  await expect(rows.filter({ hasText: 'Set up analytics events' })).toContainText('Finished');
  await expect(rows.filter({ hasText: 'Plan webinar' })).toHaveCount(0);
  await when.getByRole('button', { name: 'Future' }).click();
  await split.getByRole('button', { name: 'My subtasks' }).click();
  await expect(rows).toHaveCount(1);
  await filters.getByLabel('Date', { exact: true }).selectOption('Due between…');
  await filters.getByLabel('Due from').fill('2031-04-01');
  await expect(page.getByText('No tasks match.')).toBeVisible();
  await filters.getByLabel('Due from').fill('2031-03-01');
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(rows).toHaveCount(1);
  await filters.getByRole('button', { name: 'Clear filters' }).click();
  await split.getByRole('button', { name: 'Assigned to me' }).click();
  await when.getByRole('button', { name: 'All' }).click();
  await filters.getByLabel('Status', { exact: true }).selectOption('Anything stuck');
  await expect(rows.filter({ hasText: 'Plan webinar' })).toHaveCount(1);
  // Calendar: one week at a time, by arrows or by date, with the week kept when a task is opened
  await page.getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^This week/ })).toBeVisible();
  await expect(page.locator('.wk-day.today')).toHaveCount(1);
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('heading', { name: /^Next week/ })).toBeVisible();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByRole('heading', { name: /^Last week/ })).toBeVisible();
  await page.getByRole('button', { name: 'This week', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^This week/ })).toBeVisible();
  await page.getByLabel('Go to').fill('2031-03-06');
  await expect(page.getByRole('region', { name: 'Tue Mar 4, 2031' })).toContainText('Book the speakers');
  await expect(page.locator('.wk-card')).toHaveCount(1);
  await page.locator('.wk-card').click();
  await page.waitForURL(/\/boards\//);
  await page.goBack();
  await expect(page.locator('.wk-card')).toContainText('Subtask of Plan webinar');
  // The next tests count this project's subtasks
  for (const x of [made, loose]) await page.request.delete(`/api/items/${(await x.json()).id}`);
});

test('in-app dialogs, and handoffs between teams', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  // A new department is picked from the company's list, in an in-app dialog, not typed
  const listed = (await (await page.request.get('/api/admin')).json()).settings.departments as string[];
  await page.request.patch('/api/admin/settings', { data: { departments: [...listed, 'Clinics'] } });
  await page.reload();
  page.on('dialog', () => { throw new Error('Browser dialog should not appear'); });
  await page.getByTitle('Add department').click();
  const dlg = page.getByRole('dialog', { name: 'New department' });
  await expect(dlg.locator('input')).toHaveCount(0);
  await dlg.getByLabel('Department').selectOption('Clinics');
  await dlg.getByRole('button', { name: 'Create' }).click();
  await expect(page.locator('.ws-name', { hasText: 'Clinics' })).toBeVisible();
  // One that isn't on the list is refused, and picking one twice doesn't make two
  expect((await page.request.post('/api/workspaces', { data: { name: 'Made up' } })).status()).toBe(400);
  await page.request.post('/api/workspaces', { data: { name: 'clinics' } });
  expect((await (await page.request.get('/api/me')).json()).workspaces.filter((w: { name: string }) => w.name === 'Clinics')).toHaveLength(1);

  // Break a task into subtasks: each is a full task, shown as an indented row under its parent
  await page.locator('.ws-items a', { hasText: 'Product launch' }).click();
  await page.getByLabel('Open Write help center articles').click();
  await page.locator('.item-panel .tab', { hasText: 'Subtasks' }).click();
  for (const s of ['Outline articles', 'Draft FAQ']) {
    await page.locator('.item-panel').getByLabel('Add subtask to Write help center articles').fill(s);
    await page.locator('.item-panel').getByLabel('Add subtask to Write help center articles').press('Enter');
    await expect(page.locator('.subtask-row', { hasText: s })).toBeVisible();
  }
  // A subtask has the same columns as a task: status, owner, dates
  await page.locator('.subtask-row', { hasText: 'Outline articles' }).locator('.cell-status').click();
  await page.locator('.label-picker .pick', { hasText: 'Done' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Skip' }).click();
  await expect(page.locator('.item-panel .tab.active')).toContainText('Subtasks (1/2)');
  await page.locator('.subtask-row', { hasText: 'Draft FAQ' }).getByLabel('People').click();
  await page.locator('.popover button', { hasText: 'Ada Owner' }).click();
  await page.locator('.item-panel .crumb').click();
  await expect(page.locator('.subtask-row', { hasText: 'Draft FAQ' }).locator('.avatar:not(.empty)')).toHaveCount(1);
  // Opening a subtask shows its parent
  await page.locator('.subtask-row .task-name', { hasText: 'Draft FAQ' }).click();
  await expect(page.locator('.item-panel .crumb')).toContainText('Subtask of Write help center articles');
  await page.getByLabel('Close panel').click();
  // In the table the subtasks show nested under their task, with the counter
  await expect(page.getByRole('button', { name: '1 of 2 subtasks done in Write help center articles' })).toBeVisible();
  const child = page.locator('.grid-row.item.child', { hasText: 'Draft FAQ' });
  await expect(child).toBeVisible();
  await expect(child.locator('.cell-person .avatar:not(.empty)')).toHaveCount(1);
  await page.locator('.table-view').getByLabel('Add subtask to Write help center articles').fill('Publish to help center');
  await page.locator('.table-view').getByLabel('Add subtask to Write help center articles').press('Enter');
  await expect(page.locator('.grid-row.item.child', { hasText: 'Publish to help center' })).toBeVisible();
  await expect(page.getByRole('button', { name: '1 of 3 subtasks done in Write help center articles' })).toBeVisible();
  await page.reload();
  await expect(page.locator('.grid-row.item.child', { hasText: 'Publish to help center' })).toBeVisible();
  await page.getByRole('button', { name: 'Hide subtasks of Write help center articles' }).click();
  await expect(page.locator('.grid-row.item.child')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show subtasks of Write help center articles' }).click();
  await expect(page.locator('.grid-row.item.child')).toHaveCount(3);
  // Clicking a task's name opens it
  await page.locator('.task-name', { hasText: 'Write help center articles' }).click();
  await expect(page.locator('.item-panel')).toBeVisible();
  await page.getByLabel('Close panel').click();

  // My projects lists the projects Ada has tasks in
  await page.getByRole('link', { name: 'My projects' }).click();
  await expect(page.locator('.co-table .co-name', { hasText: 'Product launch' })).toBeVisible();
  await page.getByRole('link', { name: 'Open tasks in Product launch' }).click();
  await expect(page.locator('.focus-chip')).toContainText('Open tasks assigned to me');

  // Mark a task as needing confirmation, then finish it
  await page.locator('.ws-items a', { hasText: 'Product launch' }).click();
  await page.getByLabel('Open Write help center articles').click();
  await page.locator('.item-panel .tab', { hasText: 'Details' }).click();
  await page.locator('.handoff-box').getByRole('button', { name: 'Add' }).click();
  await page.getByLabel('What should they confirm?').fill('Articles reviewed by support');
  await page.getByLabel('Who confirms it').selectOption({ label: 'Ada Owner' });
  await page.locator('.handoff-box').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.handoff-box')).toContainText('Articles reviewed by support');
  await page.getByLabel('Close panel').click();
  const row = page.locator('.grid-row.item', { hasText: 'Write help center articles' });
  await row.locator('.cell-status').first().click();
  await page.locator('.label-picker .pick', { hasText: 'Done' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Skip' }).click();
  await expect(page.locator('.grid-row.item', { hasText: 'Confirm: Articles reviewed by support' })).toBeVisible();

  // The receiver confirms it from My tasks
  await page.getByRole('link', { name: 'My tasks' }).click();
  const section = page.locator('.mw-section', { hasText: 'To confirm for others' });
  await expect(section).toContainText('Articles reviewed by support');
  await section.getByRole('button', { name: 'Confirm Articles reviewed by support' }).click();
  await expect(page.locator('.mw-section', { hasText: 'To confirm for others' })).toHaveCount(0);

  // Handoffs page shows it answered, and admins can tune the rules
  await page.getByRole('link', { name: 'Handoffs' }).click();
  await expect(page.locator('.co-attention li', { hasText: 'Articles reviewed by support' })).toContainText('Confirmed');
  await page.getByLabel('Days before a handoff is stuck').selectOption('5');
  await page.reload();
  await expect(page.getByLabel('Days before a handoff is stuck')).toHaveValue('5');

  // Admin → Handoffs: who sees them, and two-way routes between teams
  await page.goto('/admin?tab=lists');
  for (const t of ['Operations', 'Marketing']) {
    await page.getByLabel('New departments').fill(t);
    await page.getByLabel('New departments').press('Enter');
    await expect(page.locator('.chip-list li', { hasText: t })).toBeVisible();
  }
  await page.goto('/admin?tab=handoffs');
  await page.getByLabel('From team').selectOption('Marketing');
  await page.getByLabel('To team').selectOption('Operations');
  await page.getByRole('button', { name: 'Add route' }).click();
  await page.getByRole('button', { name: 'Save routes' }).click();
  await expect(page.getByRole('button', { name: 'Marketing to Operations: both ways' })).toBeVisible();
  await page.getByText('Admins only').click();
  await expect(page.locator('.radio-list label.on')).toContainText('Admins only');
  await page.reload();
  await expect(page.locator('.radio-list label.on')).toContainText('Admins only');
  await expect(page.getByRole('link', { name: 'Handoffs' })).toBeVisible();
});

test('demo company, dropdown lists, teams, rollout, scorecards and report', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  // Admin loads the demo company
  await page.goto('/admin?tab=general');
  await page.getByRole('button', { name: 'Load demo data' }).click();
  await expect(page.locator('.ws-name', { hasText: 'Demo company' })).toBeVisible();

  // Dropdown lists hold every choice list, including default status options
  await page.goto('/admin?tab=lists');
  await expect(page.locator('.chip-list li', { hasText: 'Marketing' }).first()).toBeVisible();
  await expect(page.locator('.loc-table tr', { hasText: 'Lakeside' })).toBeVisible();
  const opt = page.getByLabel('Status options for new projects option 1');
  await opt.fill('To do');
  await page.locator('.admin-card', { hasText: 'Status options for new projects' }).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.toast', { hasText: 'Settings saved' })).toBeVisible();

  // Company view groups demo projects by department, or by person, and has no goals
  await page.getByRole('link', { name: 'Company view' }).click();
  await expect(page.locator('.co-goal', { has: page.locator('h2', { hasText: 'Demo company' }) }).locator('.co-name', { hasText: 'Hospitality standard' })).toBeVisible();
  await expect(page.getByLabel('Goal', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Individual', { exact: true })).toHaveValue('');
  await page.getByRole('group', { name: 'Group projects by' }).getByRole('button', { name: 'Individual' }).click();
  await expect(page.locator('.co-goal', { has: page.locator('h2', { hasText: 'Priya Nair' }) }).locator('.co-name', { hasText: 'Hospitality standard' })).toBeVisible();
  await page.getByRole('group', { name: 'Group projects by' }).getByRole('button', { name: 'Department' }).click();

  // Department numbers open the projects behind them, and from there the tasks
  await page.getByRole('button', { name: /^Operations: \d+ overdue$/ }).click();
  const deptDlg = page.getByRole('dialog', { name: 'Operations: overdue' });
  await expect(deptDlg.locator('tbody tr').first()).toBeVisible();
  await deptDlg.getByRole('link', { name: 'See tasks →' }).first().click();
  await expect(page.locator('.focus-chip')).toContainText('Overdue tasks');
  await page.getByRole('link', { name: 'Company view' }).click();
  await expect(page.getByRole('heading', { name: 'Company view' })).toBeVisible();

  // Filters: region narrows the Company view, and the choice carries to other pages
  await page.getByLabel('Region', { exact: true }).selectOption('West');
  await expect(page.locator('.co-name', { hasText: 'Free blood pressure checks' })).toBeVisible();
  await expect(page.locator('.co-name', { hasText: 'Standardize clinic signage' })).toHaveCount(0);
  await page.getByLabel('Clinic', { exact: true }).selectOption('Elm Grove');
  await page.getByRole('link', { name: 'Scorecards' }).click();
  await expect(page.getByLabel('Clinic', { exact: true })).toHaveValue('Elm Grove');
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'Hospitality standard' });
  await expect(page.locator('.score-loc', { hasText: 'Elm Grove' })).toBeVisible();
  await expect(page.locator('.score-region', { hasText: 'North' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.score-region', { hasText: 'North' })).toBeVisible();

  // Teams and workload: Operations people, with hours over the next weeks
  await page.getByRole('link', { name: 'Workload', exact: true }).click();
  await page.getByRole('tab', { name: 'Operations' }).click();
  const maya = page.locator('tr', { hasText: 'Maya Torres' });
  await expect(maya).toBeVisible();
  await maya.locator('.load-cell').first().click();
  await expect(page.locator('.modal')).toContainText('Maya Torres');
  await page.getByLabel('Close').click();
  // Open and overdue counts, and the department totals, open their tasks too
  await page.getByRole('button', { name: /^Maya Torres, open: \d+/ }).click();
  await expect(page.getByRole('dialog', { name: 'Maya Torres: open tasks' }).locator('.drill-list li').first()).toBeVisible();
  await page.getByLabel('Close').click();
  await page.locator('button.co-stat', { hasText: 'Overdue' }).click();
  await expect(page.getByRole('dialog', { name: 'Operations: overdue tasks' }).locator('.drill-list li').first()).toBeVisible();
  await page.getByLabel('Close').click();

  // Every number on a project's Overview opens the tasks behind it
  await page.locator('.ws-items a', { hasText: 'Hospitality standard' }).click();
  await page.getByRole('tab', { name: 'Overview' }).click();
  await page.locator('button.ov-stat', { hasText: 'Overdue' }).click();
  await expect(page.locator('.focus-chip')).toContainText('Overdue tasks');
  const overdueRows = await page.locator('.grid-row.item').count();
  expect(overdueRows).toBeGreaterThan(0);
  await expect(page.locator('.toolbar')).toContainText(`${overdueRows} of`);

  // Send a task to another team from its panel
  await page.locator('.grid-row.item').first().locator('[aria-label^="Open "]').click();
  await page.getByRole('button', { name: 'Send to another department' }).click();
  const send = page.getByRole('dialog', { name: 'Send to another department' });
  const teamPick = send.getByLabel('Department', { exact: true });
  await teamPick.selectOption({ index: 1 });
  await send.getByLabel('Person', { exact: true }).selectOption({ index: 1 });
  await send.getByLabel('What do you need from them?').fill('Check water stations');
  await send.getByLabel('Notes and details').fill('Two per waiting room');
  await send.getByRole('button', { name: 'Send request' }).click();
  await expect(page.locator('.toast', { hasText: /^Sent to/ })).toBeVisible();
  await expect(page.locator('.item-panel .update').first()).toContainText('Check water stations');
  await page.getByLabel('Close panel').click();
  await page.getByRole('button', { name: 'Show all tasks' }).click();
  await expect(page.locator('.grid-row.item', { hasText: 'Confirm: Check water stations' })).toBeVisible();

  // Who has what: tasks by team and person, split by status or phase
  await expect(page.getByRole('link', { name: 'Who has what' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Workload', exact: true }).click();
  await page.getByRole('group', { name: 'View' }).getByRole('link', { name: 'Who has what' }).click();
  await expect(page).toHaveURL(/\/teams\?view=tasks/);
  await expect(page.locator('.assign-table tr', { hasText: 'Operations' })).toBeVisible();
  await page.getByRole('group', { name: 'Rows' }).getByRole('button', { name: 'Person' }).click();
  await expect(page.locator('.assign-table tr', { hasText: 'Maya Torres' })).toBeVisible();
  await page.getByRole('group', { name: 'Split by' }).getByRole('button', { name: 'Phase' }).click();
  await page.locator('.assign-table tr', { hasText: 'Maya Torres' }).getByRole('button', { name: /total/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Maya Torres');
  await page.getByLabel('Close').click();
  await page.goto('/assignments');
  await expect(page).toHaveURL(/\/teams\?view=tasks/);
  await expect(page.locator('.assign-table')).toBeVisible();

  // Rollout grid on a demo project
  await page.locator('.ws-items a', { hasText: 'Free blood pressure checks' }).click();
  await page.getByRole('tab', { name: 'Rollout' }).click();
  // One column per region, which opens into its clinics
  const region = (name: string) => page.getByRole('button', { name: `Clinics in ${name}`, exact: true });
  const clinicHead = (name: string) => page.locator('.rollout-grid th.loc', { hasText: name });
  await expect(region('North')).toContainText('3 clinics');
  await expect(page.locator('.rollout-grid th.loc')).toHaveCount(0);
  await region('West').click();
  await expect(clinicHead('Elm Grove')).toBeVisible();
  await expect(clinicHead('Lakeside')).toHaveCount(0);
  // A region picked on another page or project that this project doesn't reach is ignored, not an empty grid
  const rolloutUrl = page.url();
  await page.evaluate((key) => { sessionStorage.setItem(key, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(key) || '{}'), region: 'Nowhere' })); }, FILTER_KEY);
  await page.goto(rolloutUrl);
  await page.getByRole('tab', { name: 'Rollout' }).click();
  await expect(region('North')).toBeVisible();
  // The Region filter narrows the grid to one region, already open
  await page.locator('.rollout-bar').getByLabel('Region').selectOption('West');
  await expect(clinicHead('Elm Grove')).toBeVisible();
  await expect(page.locator('.rollout-grid th.reg')).toHaveCount(1);
  // A region on its own closes and opens too
  await region('West').click();
  await expect(page.locator('.rollout-grid th.loc')).toHaveCount(0);
  await region('West').click();
  await expect(clinicHead('Elm Grove')).toBeVisible();
  await page.locator('.rollout-bar').getByLabel('Region').selectOption('');
  // The opened region is remembered, and every region can be opened at once
  await expect(clinicHead('Elm Grove')).toBeVisible();
  await page.getByRole('button', { name: 'Open all regions' }).click();
  await expect(clinicHead('Lakeside')).toBeVisible();
  const cell = page.getByRole('button', { name: /^Flyers with 5 community partners at Elm Grove/ });
  await expect(cell).toHaveAttribute('aria-label', /not done/);
  // Each clinic's compliance: the share of action steps it has done
  await expect(page.getByLabel('Clinic compliance')).toContainText('% compliance across 12 clinics');
  await expect(page.getByLabel('Elm Grove compliance 0%')).toBeVisible();
  await cell.click();
  await expect(cell).toHaveAttribute('aria-label', /done, waiting to confirm/);
  await expect(page.getByLabel('Elm Grove compliance 10%')).toBeVisible();
  // Mark one task "Track at each clinic": only it shows and counts, the rest are corporate tasks
  await page.getByRole('tab', { name: 'Table' }).click();
  await page.getByLabel('Open Flyers with 5 community partners').click();
  await page.locator('.item-panel .tab', { hasText: 'Details' }).click();
  await page.getByLabel('Track at each clinic').check();
  await page.getByLabel('Close panel').click();
  await expect(page.getByRole('button', { name: 'Flyers with 5 community partners is tracked at each clinic' })).toBeVisible();
  await page.getByRole('tab', { name: 'Rollout' }).click();
  await expect(page.getByLabel('Elm Grove compliance 100%')).toBeVisible();
  await expect(page.locator('.rollout-summary')).toContainText('1 action step each');
  // A clinic task can be for only some of the project's clinics
  await page.getByRole('button', { name: /^Flyers with 5 community partners$/ }).click();
  await page.locator('.item-panel .tab', { hasText: 'Details' }).click();
  await page.getByRole('group', { name: 'Task is for' }).getByRole('button', { name: 'Some clinics' }).click();
  await page.locator('.clinic-task-list').getByLabel('Elm Grove').check();
  await page.getByLabel('Close panel').click();
  await expect(page.getByLabel('Flyers with 5 community partners at Lakeside: not for this clinic')).toBeVisible();
  await expect(page.locator('.rollout-summary')).toContainText('some only at certain clinics');
  await expect(page.getByLabel('Elm Grove compliance 100%')).toBeVisible();
  // A whole phase at once: select it on the Table, then Track at each clinic
  await page.getByRole('tab', { name: 'Table' }).click();
  // The Table shows how many of its clinics are done
  await expect(page.getByRole('button', { name: 'Flyers with 5 community partners is tracked at each clinic: 1 of 1 clinics done' })).toContainText('1/1 clinics');
  await page.getByLabel('Select all').first().check();
  await page.getByRole('button', { name: 'Track at each clinic…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('.bulk-bar')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Rollout' }).click();
  await expect(page.locator('.rollout-summary')).not.toContainText(' 1 action step');
  // Subtasks sit under their main task, which counts them at each clinic instead of having its own boxes
  const order = 'Order validated BP monitors and 3 cuff sizes';
  const boardUrl = `/api/boards/${page.url().match(/boards\/(\d+)/)![1]}`;
  type Row = { id: number; name: string; group_id: number; board_id: number };
  const readBoard = async () => (await (await page.request.get(boardUrl)).json()) as { items: Row[]; plans: { place: string; due: string }[] };
  const main = (await readBoard()).items.find((i) => i.name === order)!;
  const sub = await (await page.request.post('/api/items', { data: { board_id: main.board_id, group_id: main.group_id, name: 'Check cuff sizes', parent_id: main.id } })).json();
  await page.reload();
  await page.getByRole('tab', { name: 'Rollout' }).click();
  await expect(page.locator('.rollout-main', { hasText: order })).toContainText('1 subtask');
  await expect(page.locator('.rollout-main + .rollout-sub')).toContainText('Check cuff sizes');
  await expect(page.getByLabel(`${order} at Elm Grove: 0 of 1 subtasks done`)).toBeVisible();
  await page.getByRole('button', { name: `Subtasks of ${order}` }).click();
  await expect(page.locator('.rollout-sub')).toHaveCount(0);
  await page.getByRole('button', { name: `Subtasks of ${order}` }).click();
  // Each region has its own owner and due date, and one clinic can differ
  // The task's own owner and date are set from the grid, for its subtasks too
  await page.getByRole('button', { name: `Task owner: ${order}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ada Owner' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Task owner: Check cuff sizes' }).locator('[title="Ada Owner"]')).toBeVisible();
  await page.getByRole('button', { name: `Task due date: ${order}` }).click();
  await page.getByRole('button', { name: 'Set owners and dates by region…' }).click();
  const plan = page.getByRole('dialog');
  await plan.getByLabel('Owner for West region').selectOption({ label: 'Ada Owner' });
  await plan.getByLabel('Due date for West region').fill('2020-01-15');
  await plan.getByRole('button', { name: 'Clinics in West' }).click();
  await plan.getByLabel('Due date for Elm Grove').fill('2099-02-01');
  await expect(plan.getByLabel('Clinics in West')).toContainText('1 with its own');
  await plan.getByRole('button', { name: 'Done' }).click();
  const subAt = (clinic: string) => page.getByRole('button', { name: new RegExp(`^Check cuff sizes at ${clinic}`) });
  await expect(subAt('Elm Grove')).toHaveAttribute('aria-label', /not done/);
  await expect(page.locator('.rollout-sub .rc.late')).not.toHaveCount(0);
  // Each cell shows its owner and date, and changes them in place
  await page.getByRole('button', { name: /^Owner and due date for Check cuff sizes at West: Ada Owner/ }).click();
  await page.getByRole('dialog').getByLabel('Due date for West region').fill('2020-02-20');
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: /^Owner and due date for Check cuff sizes at Westgate: Ada Owner, Feb 20/ })).toBeVisible();
  await expect.poll(async () => (await readBoard()).plans.some((p) => p.place === 'West' && p.due === '2020-02-20')).toBe(true);
  // Setting the main task sets its subtasks too, even one that had its own date
  await page.getByRole('button', { name: new RegExp(`^Owner and due date for ${order} at West:`) }).click();
  await expect(page.getByRole('dialog')).toContainText('Also sets its subtask');
  await page.getByRole('dialog').getByLabel('Due date for West region').fill('2020-03-10');
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: /^Owner and due date for Check cuff sizes at Westgate: Ada Owner, Mar 10/ })).toBeVisible();
  await page.request.post(`${boardUrl}/rollout-plan`, { data: { item_ids: [sub.id], places: [{ kind: 'region', place: 'West' }], due: null } });
  // The owner gets those clinics in My tasks without managing the region
  const mineAt = async () => ((await (await page.request.get('/api/my-work')).json()).clinics as { clinics: { name: string; steps: { name: string; due: string }[] }[] }[]).flatMap((x) => x.clinics);
  await expect.poll(async () => (await mineAt()).find((c) => c.name === 'Elm Grove')?.steps).toMatchObject([{ name: 'Check cuff sizes', due: '2099-02-01' }]);
  // A whole phase at once, for one region
  await page.getByRole('button', { name: 'Assign all tasks at North' }).click();
  await expect(page.getByRole('dialog').getByLabel('Region or clinic')).toHaveValue('region|North');
  // The rollout has tasks in more than one phase, so it asks which
  await expect(page.getByRole('dialog')).toContainText('Pick a phase to see how many tasks this changes.');
  await page.getByRole('dialog').getByLabel('Phase').selectOption('all');
  await expect(page.getByRole('dialog')).toContainText('Pick an owner, a due date or both.');
  await page.getByRole('dialog').getByLabel('Due date').fill('2098-03-01');
  await page.getByRole('dialog').getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(async () => (await readBoard()).plans.filter((p) => p.place === 'North' && p.due === '2098-03-01').length).toBeGreaterThan(1);
  // Put the project back as it was for the steps below
  const { items: all } = await readBoard();
  const cleared = await page.request.post(`${boardUrl}/rollout-plan`, { data: { item_ids: all.map((i) => i.id), owner_id: null, due: null,
    places: [{ kind: 'region', place: 'West' }, { kind: 'region', place: 'North' }, { kind: 'clinic', place: 'Elm Grove' }] } });
  expect(cleared.ok()).toBeTruthy();
  await page.request.delete(`/api/items/${sub.id}`);
  await page.reload();
  // One task is marked done by each clinic's lead, and confirmed by the regional manager
  await page.getByRole('tab', { name: 'Table' }).click();
  await page.getByLabel('Open Order validated BP monitors and 3 cuff sizes').click();
  await page.locator('.item-panel .tab', { hasText: 'Details' }).click();
  await page.getByRole('group', { name: 'Who marks each clinic done' }).getByRole('button', { name: 'Clinic lead' }).click();
  await expect(page.getByRole('group', { name: 'Who marks each clinic done' }).getByRole('button', { name: 'Clinic lead' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Close panel').click();
  // A regional manager gets their clinics' items in My tasks, grouped by clinic
  await page.goto('/admin?tab=lists');
  await page.getByLabel('Regional manager for West', { exact: true }).selectOption({ label: 'Ada Owner' });
  await expect(page.locator('.toast', { hasText: 'Settings saved' }).first()).toBeVisible();
  await page.getByLabel('Clinic lead for Elm Grove').selectOption({ label: 'Ada Owner' });
  await expect(page.locator('.toast', { hasText: 'Settings saved' }).first()).toBeVisible();
  await page.goto('/');
  const week = page.getByRole('region', { name: 'Clinic items, Free blood pressure checks' });
  await expect(week).toContainText('Regional manager, West');
  // Quick filters: task name, status, project and clinic work together, and stay on after opening another page
  const filters = page.getByRole('group', { name: 'Filters' });
  await filters.getByLabel('Clinic', { exact: true }).selectOption('Elm Grove');
  await expect(week.locator('.mw-clinic')).toHaveCount(1);
  await expect(week.locator('.mw-clinic')).toContainText('Elm Grove');
  await filters.getByLabel('Find a task').fill('approve program');
  await expect(page.locator('.mw-row')).toHaveCount(1);
  await expect(filters).toContainText('1 shown');
  await filters.getByLabel('Status', { exact: true }).selectOption('Clinic item to mark done');
  await expect(page.locator('.mw-row')).toHaveCount(1);
  await page.reload();
  await expect(filters.getByLabel('Clinic', { exact: true })).toHaveValue('Elm Grove');
  await expect(page.locator('.mw-row')).toHaveCount(1);
  await filters.getByLabel('Find a task').fill('no task is called this');
  await expect(page.getByText('Nothing in your week matches these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Show everything' }).click();
  await expect(week.locator('.mw-clinic').nth(1)).toBeVisible();
  await filters.getByLabel('Project', { exact: true }).selectOption({ label: 'Product launch' });
  await expect(week).toHaveCount(0);
  await expect(page.locator('.mw-row').first()).toBeVisible();
  await expect(page.locator('.mw-row').filter({ hasNotText: 'Product launch' })).toHaveCount(0);
  await filters.getByRole('button', { name: 'Clear filters' }).click();
  await week.locator('.mw-clinic > summary', { hasText: 'Elm Grove' }).click();
  const markApprove = week.getByRole('button', { name: 'Mark done: Approve program name and scope at Elm Grove' });
  await markApprove.click();
  await expect(markApprove).toHaveCount(0);
  await week.getByRole('button', { name: 'Mark done: Order validated BP monitors and 3 cuff sizes at Elm Grove' }).click();
  const confirmStep = week.getByRole('button', { name: 'Confirm: Order validated BP monitors and 3 cuff sizes at Elm Grove' });
  await confirmStep.click();
  await expect(confirmStep).toHaveCount(0);
  await page.goto('/admin?tab=lists');
  await page.getByLabel('Regional manager for West', { exact: true }).selectOption('');
  await expect(page.locator('.toast', { hasText: 'Settings saved' }).first()).toBeVisible();
  await page.getByLabel('Clinic lead for Elm Grove').selectOption('');
  await expect(page.getByLabel('Clinic lead for Elm Grove')).toHaveValue('');

  // Scorecards: monthly location scores and a quarterly review
  await page.getByRole('link', { name: 'Scorecards' }).click();
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'Hospitality standard' });
  await expect(page.locator('.score-region', { hasText: 'North' })).toBeVisible();
  await expect(page.locator('.score-table')).toContainText('Water offered in waiting room');
  // Admins manage the questions one by one, and can add one while scoring a clinic
  await page.getByRole('button', { name: /^Questions/ }).click();
  const qs = page.getByRole('dialog', { name: 'Scorecard questions' });
  await expect(qs.locator('.q-list li')).toHaveCount(4);
  await qs.getByLabel('New question').fill('Front desk greets within 30 seconds');
  await qs.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(qs.locator('.q-list li')).toHaveCount(5);
  await qs.getByRole('button', { name: 'Save questions' }).click();
  await expect(page.locator('.score-table')).toContainText('Front desk greets within 30 seconds');
  await page.getByRole('button', { name: 'Edit score for Lakeside' }).click();
  const sc = page.getByRole('dialog');
  await sc.getByLabel('New question').fill('Exam rooms stocked');
  await sc.getByRole('button', { name: 'Add question' }).click();
  await expect(sc.locator('.yn-list li')).toHaveCount(6);
  await sc.getByRole('group', { name: 'Exam rooms stocked' }).getByRole('button', { name: 'Yes' }).click();
  await sc.getByRole('group', { name: 'Front desk greets within 30 seconds' }).getByRole('button', { name: 'No' }).click();
  await sc.getByRole('button', { name: 'Save score' }).click();
  await expect(page.locator('.score-table')).toContainText('Exam rooms stocked');
  // Answers can be changed or cleared later
  await page.getByRole('button', { name: 'Edit score for Lakeside' }).click();
  const again = page.getByRole('dialog');
  await expect(again.getByRole('group', { name: 'Exam rooms stocked' }).getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-pressed', 'true');
  await again.getByRole('group', { name: 'Exam rooms stocked' }).getByRole('button', { name: 'Yes' }).click();
  await expect(again.getByRole('group', { name: 'Exam rooms stocked' }).getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-pressed', 'false');
  await again.getByRole('button', { name: 'Clear all answers' }).click();
  await again.getByRole('button', { name: 'Save score' }).click();
  await expect(page.getByRole('button', { name: 'Enter score for Lakeside' })).toBeVisible();
  // The project's Overview shows this month's compliance and links back here
  await page.locator('.ws-items a', { hasText: 'Hospitality standard' }).click();
  await page.getByRole('tab', { name: 'Overview' }).click();
  await expect(page.getByRole('region', { name: 'Compliance this month' })).toContainText('clinics scored');
  // The success measure fills itself in from the clinic scores
  const autoRow = page.locator('.ov-card tr', { hasText: 'Clinics at 90%+ compliance' });
  await expect(autoRow).toContainText('Auto');
  await autoRow.click();
  const measure = page.getByRole('dialog', { name: 'Success measure' });
  await expect(measure.getByLabel('Where the number comes from')).toHaveValue('clinics_at_goal');
  await expect(measure.getByLabel('Where it is now')).toBeDisabled();
  await expect(measure).toContainText('Filled in automatically');
  await measure.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('link', { name: 'Enter scores' }).click();
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue(/\d+/);
  await expect(page.locator('.score-table')).toContainText('Exam rooms stocked');
  // The outcome sits beside the score, and the cut-offs follow the project's compliance goal
  await expect(page.locator('.outcome', { hasText: 'Clinics at 90%+ compliance' })).toContainText('Today');
  await expect(page.locator('.band-goal', { hasText: '90%+ at goal' })).toBeVisible();
  await page.getByRole('link', { name: 'Compliance goal 90%' }).click();
  await page.getByLabel('Compliance goal (%)').fill('95');
  const saved = page.waitForResponse((r) => r.url().includes('/api/boards/') && r.request().method() === 'PATCH');
  await page.getByLabel('Compliance goal (%)').blur();
  expect((await saved).ok()).toBe(true);
  await page.getByRole('link', { name: 'Scorecards' }).click();
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'Hospitality standard' });
  await expect(page.locator('.band-goal', { hasText: '95%+ at goal' })).toBeVisible();
  await expect(page.locator('.band-coach', { hasText: '75 to 94% coach' })).toBeVisible();
  // A project without clinics is scored from tasks done on time; nobody types it in
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'Product launch' });
  await expect(page.getByText('the share of its tasks due that month that were done by their due date')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Questions/ })).toHaveCount(0);
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'Hospitality standard' });
  await page.locator('tr', { hasText: 'Hospitality standard' }).getByRole('button', { name: 'Open review' }).click();
  await page.getByRole('dialog').locator('textarea').fill('Most regions improved; South still needs training.');
  await page.getByRole('button', { name: 'Continue as planned' }).click();
  await expect(page.locator('.co-attention li', { hasText: 'Continue as planned' })).toBeVisible();

  // The CEO / COO report reads the same live data
  await expect(page.getByRole('link', { name: 'CEO / COO report' })).toHaveCount(0);
  await page.goto('/report');
  await expect(page.locator('.report-block').first()).toContainText('active');
  await expect(page.locator('.report-block').first()).toContainText(/Operations: \d+ of \d+ on track/);
  await expect(page.getByLabel('Goal', { exact: true })).toHaveCount(0);
  await expect(page.locator('.report')).toContainText('Hospitality standard');

  // Dashboards: a card per dashboard with what it covers; picking one opens it underneath
  await page.getByRole('link', { name: 'Dashboards' }).click();
  const demoCard = page.getByRole('option', { name: /Demo overview/ });
  await expect(demoCard).toContainText('Covers');
  await expect(page.getByRole('option', { name: /Launch overview/ })).toBeVisible();
  await demoCard.click();
  await expect(demoCard).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.dashboard.embedded h1')).toContainText('Demo overview');
  await expect(page.locator('.dashboard.embedded .widget').first()).toBeVisible();

  // Scope: a region-wide project takes its clinics from the Admin list, and renames carry through
  await page.locator('.ws-items a', { hasText: 'More patient surveys completed' }).click();
  await page.getByRole('tab', { name: 'Overview' }).click();
  const scope = page.locator('.ov-scope');
  await scope.getByRole('button', { name: 'Regions' }).click();
  await scope.getByLabel(/^North/).check();
  await expect(scope).toContainText('3 clinics in 1 region');
  await scope.getByRole('button', { name: 'Company-wide' }).click();
  await expect(scope).toContainText('12 clinics in 4 regions');
  await scope.getByRole('button', { name: 'Regions' }).click();
  await expect(scope).toContainText('3 clinics in 1 region');
  await page.goto('/admin?tab=lists');
  // Each region has a manager, and each clinic can have a lead; a rename keeps the manager
  await page.getByLabel('Regional manager for North', { exact: true }).selectOption({ label: 'Ada Owner' });
  await expect(page.locator('.toast', { hasText: 'Settings saved' }).first()).toBeVisible();
  await page.getByLabel('Clinic lead for Lakeside').selectOption({ label: 'Ada Owner' });
  await expect(page.getByLabel('Clinic lead for Lakeside')).not.toHaveValue('');
  await page.locator('.loc-region-head > p').getByText('North', { exact: true }).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('North East');
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast', { hasText: 'Region renamed everywhere' })).toBeVisible();
  await expect(page.getByLabel('Regional manager for North East')).not.toHaveValue('');
  await page.reload();
  await expect(page.getByLabel('Regional manager for North East')).not.toHaveValue('');
  await expect(page.getByLabel('Clinic lead for Lakeside')).not.toHaveValue('');
  await page.getByLabel('Region for Lakeside').selectOption('South');
  await expect(page.locator('.toast', { hasText: 'Settings saved' }).first()).toBeVisible();
  await page.locator('.ws-items a', { hasText: 'More patient surveys completed' }).click();
  await page.getByRole('tab', { name: 'Overview' }).click();
  await expect(page.locator('.ov-scope').getByLabel(/^North East/)).toBeChecked();
  await expect(page.locator('.ov-scope')).toContainText('2 clinics in 1 region');

  // Paste many clinics at once; one already in the list just takes the new region
  await page.goto('/admin?tab=lists');
  await page.getByText('Paste a list of clinics').click();
  await page.getByLabel('Clinics to paste').fill('Berea, Cleveland\nEuclid, Cleveland\nLakeside, Cleveland');
  await page.getByRole('button', { name: 'Add 3 clinics' }).click();
  await expect(page.getByLabel('Region for Berea')).toHaveValue('Cleveland');
  await expect(page.getByLabel('Region for Lakeside')).toHaveValue('Cleveland');
});

test('import a project from an Excel project sheet', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  await page.locator('.sidebar .new-project').click();
  const dlg = page.getByRole('dialog', { name: 'New project' });
  await dlg.getByRole('button', { name: 'Import from Excel' }).click();
  await expect(dlg.getByRole('link', { name: 'Download sample Excel' })).toHaveAttribute('href', '/planascend-project-sheet.xlsx');
  await dlg.getByLabel('Project sheet (.xlsx)').setInputFiles('tests/fixtures/import-project.xlsx');
  const summary = dlg.getByLabel('What will be created');
  await expect(summary).toContainText('Imported clinic rollout');
  await expect(summary).toContainText('2 phases, 6 tasks and 2 subtasks');
  await expect(summary).toContainText('2 success measures, 1 scorecard questions');
  await expect(summary).toContainText('2 clinics, 3 clinic boxes already marked');
  await expect(summary).toContainText('1 task is tracked at each clinic, 1 marked done by clinic leads');
  await expect(dlg.locator('.import-warnings')).toContainText('Zed Unknown');
  await expect(dlg.locator('.import-warnings')).toContainText('Nowhere');
  await dlg.getByRole('button', { name: 'Create project' }).click();
  await page.waitForURL(/\/boards\/\d+/);
  const table = page.locator('.table-view');
  await expect(table).toContainText('Order posters');
  await expect(table).toContainText('Go-live call');
  await expect(page.locator('.group-head', { hasText: '1 Get ready' }).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Overview' }).click();
  await expect(page.locator('.ov-card tr', { hasText: 'Clinics live' })).toContainText('2 of 2');
  await expect(page.locator('.ov-card tr', { hasText: 'Steps done on time' })).toContainText('Auto');
  // "Each clinic: Yes" made Order posters the one clinic task, marked by clinic leads
  await page.getByRole('tab', { name: 'Rollout' }).click();
  await page.getByRole('button', { name: 'Open all regions' }).click();
  await expect(page.locator('.rollout-grid')).toContainText('Order posters');
  await expect(page.locator('.rollout-grid')).not.toContainText('Go-live call');
  // Only one phase is in the rollout, so it is filled in
  await page.getByRole('button', { name: 'Set owners and dates' }).click();
  await expect(page.locator('.plan-phase')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: /^Order posters$/ }).click();
  await page.locator('.item-panel .tab', { hasText: 'Details' }).click();
  await expect(page.getByRole('group', { name: 'Who marks each clinic done' }).getByRole('button', { name: 'Clinic lead' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Close panel').click();

  // One workbook, one project per tab; a tab with no project (Lists) is skipped
  await page.locator('.sidebar .new-project').click();
  const many = page.getByRole('dialog', { name: 'New project' });
  await many.getByRole('button', { name: 'Import from Excel' }).click();
  await many.getByLabel('Project sheet (.xlsx)').setInputFiles('tests/fixtures/import-projects.xlsx');
  await expect(many.getByText('2 projects in this file')).toBeVisible();
  await expect(many.getByText('skipped tab with no project: Lists')).toBeVisible();
  await expect(many.getByLabel('What will be created: Second clinic rollout')).toContainText('2 phases, 6 tasks and 2 subtasks');
  await expect(many.getByLabel('Department for Imported clinic rollout')).toBeVisible();
  await many.getByRole('button', { name: 'Create 2 projects' }).click();
  await expect(many.getByText('2 projects created.')).toBeVisible();
  await many.getByRole('link', { name: 'Second clinic rollout' }).click();
  await page.waitForURL(/\/boards\/\d+/);
  await expect(page.locator('.table-view')).toContainText('Order posters');
  // The sample sheet itself imports: phases written once, a Notes column, repeating tasks
  await page.locator('.sidebar .new-project').click();
  const sample = page.getByRole('dialog', { name: 'New project' });
  await sample.getByRole('button', { name: 'Import from Excel' }).click();
  await sample.getByLabel('Project sheet (.xlsx)').setInputFiles('public/planascend-project-sheet.xlsx');
  await expect(sample.getByLabel('What will be created')).toContainText('4 phases');
  await sample.getByRole('button', { name: 'Create project' }).click();
  await page.waitForURL(/\/boards\/\d+/);
  await expect(page.locator('.group-head', { hasText: '4 Keep it working' }).first()).toBeVisible();
  await expect(page.locator('.table-view')).toContainText('Legal reviewed the opt-out line');
  const weekly = page.locator('.grid-row.item', { hasText: 'Weekly report by clinic' });
  await expect(weekly).toHaveCount(1);
  await expect(weekly.locator('.repeat-chip')).toHaveText('↻ Weekly');
  await weekly.locator('.cell-status').first().click();
  await page.locator('.label-picker .pick', { hasText: 'Done' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Skip' }).click();
  // Done makes the next one, a week on, back at the start
  await expect(weekly).toHaveCount(2);
  await expect(weekly.filter({ hasNotText: 'Jan 8, 2027' })).toHaveCount(1);
});

test('reporting line, phase owners and My org', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  // Admin sets who reports to whom; the demo's COO now reports to Ada
  await page.goto('/admin');
  // Notification emails: a company default and a log of what was sent
  await page.goto('/admin?tab=access');
  await page.getByLabel('Default notification emails').selectOption('daily');
  await expect(page.getByLabel('Default notification emails')).toHaveValue('daily');
  await page.getByRole('button', { name: 'Show email log' }).click();
  await expect(page.getByText('No emails sent yet.')).toBeVisible();
  await page.getByLabel('Default notification emails').selectOption('off');
  await expect(page.getByLabel('Default notification emails')).toHaveValue('off');
  await page.goto('/admin');
  await page.getByLabel('Maya Torres reports to').selectOption({ label: 'Ada Owner' });
  await expect(page.getByLabel('Maya Torres reports to')).toHaveValue(/\d+/);
  // A loop is refused
  await page.getByLabel('Ada Owner reports to').selectOption({ label: 'Chris Doyle' });
  await expect(page.locator('.toast').last()).toContainText('loop');

  // Company view narrows to an org or to one person
  await page.goto('/company');
  // My org narrows to work owned by Ada or anyone under her
  await page.getByRole('group', { name: 'Whose projects' }).getByRole('button', { name: 'My org' }).click();
  await expect(page.locator('.co-name', { hasText: 'Hospitality standard' })).toBeVisible();
  // One person: only the projects Priya owns or works on
  await page.getByRole('group', { name: 'Whose projects' }).getByRole('button', { name: 'Everyone' }).click();
  const allCount = await page.locator('.co-name').count();
  await page.getByLabel('Individual', { exact: true }).selectOption({ label: 'Priya Nair' });
  await expect(page.locator('.co-name', { hasText: 'Hospitality standard' })).toBeVisible();
  expect(await page.locator('.co-name').count()).toBeLessThan(allCount);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.co-name')).toHaveCount(allCount);

  // A director owns one phase of a project
  await page.locator('.ws-items a', { hasText: 'Hospitality standard' }).click();
  await page.getByRole('button', { name: 'Set an owner for Monthly checks' }).click();
  await page.locator('.menu button', { hasText: 'Priya Nair' }).click();
  await expect(page.getByRole('button', { name: 'Monthly checks is owned by Priya Nair' })).toBeVisible();

  // My projects can widen to the whole org
  await page.getByRole('link', { name: 'My projects' }).click();
  await page.getByRole('group', { name: 'Whose projects' }).getByRole('button', { name: /My org/ }).click();
  await expect(page.locator('.co-stat', { hasText: "My org's projects" })).toBeVisible();
  await expect(page.locator('.co-name', { hasText: 'Hospitality standard' })).toBeVisible();

  // Workload has a My org tab across departments
  await page.getByRole('link', { name: 'Workload' }).click();
  await page.getByRole('tab', { name: 'My org' }).click();
  await expect(page.locator('.page-pad')).toContainText('Priya Nair');

  // My team: only Maya reports to Ada directly; the rest are further down
  await page.getByRole('link', { name: 'My team' }).click();
  const people = page.getByRole('region', { name: 'People' });
  await expect(people.locator('tbody tr')).toHaveCount(1);
  await expect(people).toContainText('Maya Torres');
  await page.getByRole('group', { name: 'Whose tasks' }).getByRole('button', { name: 'Everyone under me (10)' }).click();
  await expect(people.locator('tbody tr')).toHaveCount(10);
  await expect(page.getByRole('region', { name: 'Needs attention' })).toContainText('Protocol thresholds for results card wording');
  // Each number opens exactly that many tasks
  const list = page.getByRole('region', { name: 'Team tasks' });
  const tile = page.locator('.team-tiles .co-stat', { hasText: 'Overdue' });
  await tile.click();
  await expect(list.locator('.task-row')).toHaveCount(Number(await tile.locator('strong').textContent()));
  const grace = people.getByRole('button', { name: /^Grace Lin, overdue: / });
  await grace.click();
  await expect(list.getByRole('heading', { name: "Grace Lin's tasks" })).toBeVisible();
  await expect(list.locator('.task-row')).toHaveCount(Number(await grace.textContent()));
  await expect(list.locator('.task-row', { hasText: 'Install interior wayfinding' })).toContainText('Overdue');
});

test('assign many tasks at once, and stuck tasks alert the project owner', async ({ browser }) => {
  const owner = await browser.newPage();
  await owner.goto('/signin');
  await owner.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await owner.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await owner.getByRole('button', { name: 'Sign in' }).click();
  await owner.waitForURL('/');
  const zoe = await (await browser.newContext()).newPage();
  await signUp(zoe, 'Zoe Helper', `zoe-${stamp}@example.com`);
  const meOwner = await (await owner.request.get('/api/me')).json();
  const uid = (name: string) => meOwner.users.find((u: { name: string }) => u.name === name)?.id;

  // A project Ada owns, with three tasks
  const boardId = (await (await owner.request.post('/api/boards', { data: { workspace_id: meOwner.workspaces[0].id, name: 'Bulk check' } })).json()).id;
  await owner.request.patch(`/api/boards/${boardId}`, { data: { overview: { owner_id: uid('Ada Owner') } } });
  const full = await (await owner.request.get(`/api/boards/${boardId}`)).json();
  await owner.request.post('/api/items', { data: { board_id: boardId, group_id: full.groups[0].id, name: 'Third item' } });

  // Tick the whole phase and give it to two people; each hears once
  await owner.goto(`/boards/${boardId}`);
  await owner.getByLabel('Select all').first().check();
  await owner.getByRole('button', { name: 'Assign to…' }).click();
  let dlg = owner.getByRole('dialog', { name: 'Assign 3 tasks' });
  await dlg.getByRole('button', { name: /Zoe Helper/ }).click();
  await dlg.getByRole('button', { name: /Ben Teammate/ }).click();
  await dlg.getByRole('button', { name: 'Assign 3 tasks' }).click();
  await expect(owner.locator('.toast').last()).toContainText('3 tasks assigned to Zoe Helper, Ben Teammate');
  await expect(owner.locator('.bulk-bar')).toHaveCount(0);
  await expect(owner.locator('.grid-row.item .avatar[title="Zoe Helper"]')).toHaveCount(3);
  await expect(owner.locator('.grid-row.item .avatar[title="Ben Teammate"]')).toHaveCount(3);
  const zoeNotes = await (await zoe.request.get('/api/notifications')).json();
  expect(zoeNotes.map((n: { text: string }) => n.text)).toEqual(['Ada Owner assigned you to 3 tasks in Bulk check']);

  // Replace takes the others off
  await owner.getByLabel('Select Third item').check();
  await owner.getByRole('button', { name: 'Assign to…' }).click();
  dlg = owner.getByRole('dialog', { name: 'Assign 1 task' });
  await dlg.getByRole('button', { name: /Zoe Helper/ }).click();
  await dlg.getByRole('button', { name: 'Replace who is there' }).click();
  await dlg.getByRole('button', { name: 'Assign 1 task' }).click();
  await expect(owner.locator('.grid-row.item .avatar[title="Ben Teammate"]')).toHaveCount(2);

  // Zoe is stuck: Ada, who isn't on the task, gets one alert with the note
  await zoe.goto('/');
  await zoe.getByRole('button', { name: "I'm stuck on Third item" }).click();
  await zoe.getByLabel('What do you need?').fill('Waiting on Finance');
  await zoe.getByRole('button', { name: 'Mark stuck' }).click();
  await expect(zoe.locator('.toast').last()).toContainText('Marked as stuck. Ada Owner has been told.');
  await owner.reload();
  await owner.locator('.side-link', { hasText: 'Notifications' }).click();
  await expect(owner.locator('.inbox li', { hasText: 'Zoe Helper is stuck on "Third item": Waiting on Finance' })).toHaveCount(1);
  await owner.locator('.inbox li button', { hasText: 'Zoe Helper is stuck' }).click();
  await expect(owner.locator('.update', { hasText: 'Stuck: Waiting on Finance' })).toBeVisible();

  // The status on the board sends it too, and changing something else on a stuck task doesn't repeat it
  const stuckNotes = async () => (await (await owner.request.get('/api/notifications')).json()).filter((n: { text: string }) => /Zoe Helper (is stuck|marked)/.test(n.text)).length;
  const col = (t: string) => full.board.columns.find((c: { type: string }) => c.type === t).id;
  const first = full.items[0].id;
  await zoe.request.patch(`/api/items/${first}`, { data: { values: { [col('status')]: 's_stuck' } } });
  expect(await stuckNotes()).toBe(2);
  await zoe.request.patch(`/api/items/${first}`, { data: { values: { [col('date')]: '2030-01-01' } } });
  expect(await stuckNotes()).toBe(2);
  // The owner is the one stuck, with nobody above them: the app says nobody was told
  const own = await (await owner.request.patch(`/api/items/${full.items[1].id}`, { data: { values: { [col('status')]: 's_stuck' } } })).json();
  expect(own.stuck_told).toBeNull();
});

test('projects limited by department: every way in is closed, own work stays open', async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage();
  const mia = await (await browser.newContext()).newPage();
  await owner.request.post('/api/auth/signin', { data: { email: `ada-${stamp}@example.com`, password: 'correct-horse-42' } });
  await signUp(mia, 'Mia Marketing', `mia-${stamp}@example.com`);
  const get = async (p: Page, u: string) => (await p.request.get(`/api${u}`)).json();
  const code = async (p: Page, method: 'get' | 'post' | 'patch' | 'delete', u: string, data?: unknown) => (await p.request[method](`/api${u}`, data ? { data } : undefined)).status();
  const me = await get(owner, '/me');
  const miaId = (await get(mia, '/me')).user.id as number;
  const { departments: before, handoffAccess } = (await get(owner, '/admin')).settings as { departments: string[]; handoffAccess: Record<string, unknown> };
  await owner.request.patch('/api/admin/settings', { data: { departments: [...new Set([...before, 'Marketing', 'Finance'])], handoffAccess: { ...handoffAccess, visibility: 'everyone' } } });
  const make = async (name: string, department: string) => {
    const id = (await (await owner.request.post('/api/boards', { data: { workspace_id: me.workspaces[0].id, name } })).json()).id as number;
    await owner.request.patch(`/api/boards/${id}`, { data: { overview: { department } } });
    return id;
  };
  const brand = await make('Brand refresh', 'Marketing'), audit = await make('Yearly audit', 'Finance');
  // Picking a department on the Overview also moves the project there in the sidebar
  const folderOf = async (board: number) => ((await get(owner, '/me')).workspaces as { name: string; boards: { id: number }[] }[]).find((w) => w.boards.some((b) => b.id === board))?.name;
  expect([await folderOf(brand), await folderOf(audit)]).toEqual(['Marketing', 'Finance']);
  // One that isn't on the list yet moves as soon as an admin adds it
  const later = await make('Payroll switch', 'Payroll');
  expect(await folderOf(later)).toBe(me.workspaces[0].name);
  const listNow = (await get(owner, '/admin')).settings.departments as string[];
  await owner.request.patch('/api/admin/settings', { data: { departments: [...listNow, 'Payroll'] } });
  expect(await folderOf(later)).toBe('Payroll');
  await owner.request.delete(`/api/boards/${later}`);
  // On the page itself, the sidebar follows straight away
  await owner.goto(`/boards/${brand}`);
  await owner.getByRole('tab', { name: 'Overview' }).click();
  const pickDept = owner.locator('.ov-card label', { hasText: 'Department' }).locator('select');
  for (const d of ['Finance', 'Marketing']) {
    await pickDept.selectOption(d);
    await expect(owner.locator('.ws', { hasText: d }).locator('.ws-items a', { hasText: 'Brand refresh' })).toBeVisible();
  }
  const full = await get(owner, `/boards/${audit}`);
  const task = full.items[0], person = full.board.columns.find((c: { type: string }) => c.type === 'person').id as string;
  // While the limit is off, everyone opens everything
  expect(await code(mia, 'get', `/boards/${audit}`)).toBe(200);

  // An admin sets the department and turns the limit on
  await owner.goto('/admin');
  await owner.getByLabel('Department for Mia Marketing').selectOption('Marketing');
  await expect(owner.getByText('Mia Marketing is now in Marketing')).toBeVisible();
  await owner.locator('.dept-limit .switch').click();
  await expect(owner.getByLabel('Limit projects by department')).toBeChecked();
  // Nobody moves themselves to another department
  expect(await code(mia, 'patch', `/people/${miaId}`, { department: 'Finance' })).toBe(403);

  // The sidebar, the lists and direct links all leave Finance out
  await mia.goto('/');
  await expect(mia.locator('.ws-items a', { hasText: 'Brand refresh' })).toBeVisible();
  await expect(mia.locator('.ws-items a', { hasText: 'Yearly audit' })).toHaveCount(0);
  await mia.goto(`/boards/${audit}`);
  await expect(mia.getByText('This project is limited to its department.')).toBeVisible();
  for (const u of ['/me', '/company', '/my-projects?scope=org', '/workload', '/assignments', '/scorecards', '/handoffs', '/dashboards', '/notifications']) {
    const r = await mia.request.get(`/api${u}`);
    expect(r.status(), u).toBe(200);
    expect(await r.text(), u).not.toContain('Yearly audit');
  }
  expect(await (await mia.request.get('/api/company')).text()).toContain('Brand refresh');
  expect(await code(mia, 'get', `/boards/${brand}`)).toBe(200);
  expect(await code(mia, 'get', `/boards/${audit}?part=board`)).toBe(403);
  expect(await code(mia, 'patch', `/boards/${audit}`, { name: 'Taken' })).toBe(403);
  expect(await code(mia, 'get', `/items/${task.id}`)).toBe(403);
  expect(await code(mia, 'patch', `/items/${task.id}`, { values: { [person]: [miaId] } })).toBe(403);
  expect(await code(mia, 'post', `/items/${task.id}/updates`, { body: 'Hello' })).toBe(403);
  expect(await code(mia, 'patch', `/groups/${task.group_id}`, { title: 'Taken' })).toBe(403);
  expect(await code(mia, 'get', `/scorecards/${audit}`)).toBe(403);
  expect(await code(mia, 'post', '/items', { board_id: audit, group_id: task.group_id, name: 'Sneaky' })).toBe(403);
  expect(await code(mia, 'post', '/items/bulk', { action: 'delete', ids: [task.id] })).toBe(403);

  // A project she makes starts in her department
  const own = (await (await mia.request.post('/api/boards', { data: { workspace_id: me.workspaces[0].id, name: 'Mia plan' } })).json()).id;
  expect((await get(mia, `/boards/${own}`)).board.overview.department).toBe('Marketing');

  // Work in it opens the project; taking the work away closes it
  await owner.request.patch(`/api/items/${task.id}`, { data: { values: { [person]: [miaId] } } });
  expect(await code(mia, 'get', `/boards/${audit}`)).toBe(200);
  await owner.request.patch(`/api/items/${task.id}`, { data: { values: { [person]: [] } } });
  expect(await code(mia, 'get', `/boards/${audit}`)).toBe(403);
  // Starring it doesn't open the way to a closed project
  expect(await code(mia, 'patch', '/me', { favorite: { kind: 'board', id: audit, on: true } })).toBe(403);
  // So does owning a phase
  await owner.request.patch(`/api/groups/${task.group_id}`, { data: { owner_id: miaId } });
  expect(await code(mia, 'get', `/boards/${audit}`)).toBe(200);
  await owner.request.patch(`/api/groups/${task.group_id}`, { data: { owner_id: null } });
  // And running a clinic whose tasks are tracked there
  const places = (await get(owner, '/admin')).settings.locations;
  await owner.request.patch('/api/admin/settings', { data: { locations: [...places, { name: 'Dept test clinic', region: '', lead_id: miaId }] } });
  await owner.request.patch(`/api/boards/${audit}`, { data: { overview: { scope: 'locations', locations: ['Dept test clinic'] } } });
  expect(await code(mia, 'get', `/boards/${audit}`)).toBe(403);
  await owner.request.patch(`/api/items/${task.id}`, { data: { per_clinic: true } });
  expect(await code(mia, 'get', `/boards/${audit}`)).toBe(200);

  // Admins open everything, and turning the limit off opens it all again
  expect(await code(owner, 'get', `/boards/${own}`)).toBe(200);
  await owner.request.patch('/api/admin/settings', { data: { limitByDepartment: false, locations: places, departments: before, handoffAccess } });
  await owner.request.patch(`/api/items/${task.id}`, { data: { per_clinic: false } });
  expect(await code(mia, 'get', `/boards/${audit}`)).toBe(200);
  for (const b of [brand, audit, own]) await owner.request.delete(`/api/boards/${b}`);
});

test('viewers can look but not change', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ben-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  const r = await page.request.post('/api/workspaces', { data: { name: 'Nope' } });
  expect(r.status()).toBe(403);
  // Ben's Clinic manager role leaves out Scorecards: no menu link, a notice on the page, and no data
  await expect(page.getByRole('link', { name: 'Scorecards' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Company view' })).toBeVisible();
  // Without "All projects", Company view holds only projects Ben (or people under him) work on, with no switch
  const me = (await (await page.request.get('/api/me')).json()).user.id;
  const co = await (await page.request.get('/api/company')).json();
  const shown = co.goals.flatMap((g: { projects: { people: number[] }[] }) => g.projects);
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.every((p: { people: number[] }) => p.people.includes(me))).toBe(true);
  await page.goto('/company');
  await expect(page.locator('.co-intro')).toContainText('Every project in your org');
  await expect(page.getByRole('group', { name: 'Whose projects' })).toHaveCount(0);
  await page.goto('/scorecards');
  await expect(page.locator('.page-pad')).toContainText("doesn't include Scorecards & reviews");
  // The report is still in the role (hidden from the menu for now), so it opens by its address
  await page.goto('/report');
  await expect(page.locator('.page-pad')).not.toContainText("doesn't include");
  // The report still reads scorecards, so only a feature left out everywhere is refused outright
  expect((await page.request.get('/api/ideas')).status()).toBe(403);
  // Nobody reports to Ben: no My team link, no one in his team, and the whole company is for admins
  await expect(page.getByRole('link', { name: 'My team' })).toHaveCount(0);
  expect((await (await page.request.get('/api/team?scope=org')).json())).toEqual({ people: [], tasks: [] });
  expect((await page.request.get('/api/team?scope=all')).status()).toBe(403);
  // Handoffs were set to admins only, so the page and its data are hidden from a viewer
  await expect(page.getByRole('link', { name: 'Handoffs' })).toHaveCount(0);
  expect((await page.request.get('/api/handoffs')).status()).toBe(403);
  // Automations are admin only: no Automate button on a board, and the API refuses changes
  await page.locator('.sidebar a[href^="/boards/"]').first().click();
  await expect(page.locator('.board-title-row h1')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Automate/ })).toHaveCount(0);
  const boardId = page.url().split('/boards/')[1];
  const auto = await page.request.post(`/api/boards/${boardId}/automations`, { data: { trigger: { type: 'item_created' }, action: { type: 'set_date_today', columnId: 'x' } } });
  expect(auto.status()).toBe(403);
  // With the server's admin setup code, a non-admin can make their own account an admin
  await page.locator('.side-user').click();
  await page.getByRole('button', { name: 'Become admin' }).click();
  await page.getByLabel('Admin setup code').fill('wrong-code-wrong-code');
  await page.locator('.modal').getByRole('button', { name: 'Become admin' }).click();
  await expect(page.locator('.modal .form-error')).toContainText("isn't right");
  await page.getByLabel('Admin setup code').fill('test-setup-code-0123456789');
  await page.locator('.modal').getByRole('button', { name: 'Become admin' }).click();
  await expect(page.getByRole('link', { name: 'Admin' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Automate/ })).toBeVisible();
  // New project: name it, pick a listed department that isn't in the sidebar yet, and land on its Overview without a Sponsor field
  const lists = (await (await page.request.get('/api/admin')).json()).settings.departments as string[];
  await page.request.patch('/api/admin/settings', { data: { departments: [...lists, 'New sites'] } });
  await page.reload();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Open Elm Grove clinic');
  await page.getByLabel('Department', { exact: true }).selectOption('New sites');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.board-title-row h1')).toContainText('Open Elm Grove clinic');
  await expect(page.locator('.ws', { hasText: 'New sites' }).locator('.ws-items a', { hasText: 'Open Elm Grove clinic' })).toBeVisible();
  await page.getByRole('button', { name: 'Overview' }).or(page.getByRole('tab', { name: 'Overview' })).first().click();
  await expect(page.locator('.ov-card label', { hasText: 'Department' }).locator('select')).toHaveValue('New sites');
  await expect(page.getByText('Project owner')).toBeVisible();
  await expect(page.getByText('Sponsor', { exact: true })).toHaveCount(0);
});

test('favorites: star projects and departments, each person their own', async ({ page, browser }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');
  const fav = page.getByRole('region', { name: 'Favorites' });
  await expect(fav).toContainText('Click the star');
  const me = await (await page.request.get('/api/me')).json();
  const ws = me.workspaces.find((w: { boards: unknown[] }) => w.boards.length) as { id: number; name: string; boards: { id: number; name: string }[] };
  const project = ws.boards[0];
  const inList = (label: string) => page.locator('.ws').getByRole('button', { name: label, exact: true });
  await inList(`Add ${project.name} to favorites`).click();
  await inList(`Add ${ws.name} to favorites`).click();
  // They are still there after a reload; the department opens to its projects
  await expect.poll(async () => (await (await page.request.get('/api/me')).json()).favorites).toEqual({ boards: [project.id], workspaces: [ws.id] });
  await page.reload();
  await expect(fav.getByRole('link', { name: project.name, exact: true })).toHaveCount(1);
  await fav.getByRole('button', { name: ws.name, exact: true }).click();
  await expect(fav.getByRole('link', { name: project.name, exact: true })).toHaveCount(2);
  await fav.getByRole('link', { name: project.name, exact: true }).last().click();
  await page.waitForURL(`/boards/${project.id}`);
  // The star at the top of the project takes it off again
  await page.locator('.board-head').getByRole('button', { name: `Remove ${project.name} from favorites` }).click();
  await expect(fav.getByRole('link', { name: project.name, exact: true })).toHaveCount(1);
  // Nobody else sees them, and a made-up project is ignored
  const other = await browser.newPage();
  await other.request.post('/api/auth/signup', { data: { name: 'Fay Fan', email: `fay-${stamp}@example.com`, password: 'correct-horse-42' } });
  await other.request.patch('/api/me', { data: { favorite: { kind: 'board', id: 99999999, on: true } } });
  expect((await (await other.request.get('/api/me')).json()).favorites).toEqual({ boards: [], workspaces: [] });
  await other.close();
});
