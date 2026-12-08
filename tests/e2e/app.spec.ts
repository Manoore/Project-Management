import { expect, test, type Page } from '@playwright/test';

const stamp = Date.now();

async function signUp(page: Page, name: string, email: string) {
  await page.goto('/signup');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('/');
}

test('sign up lands on My work with a sample board', async ({ page }) => {
  await signUp(page, 'Ada Owner', `ada-${stamp}@example.com`);
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Ada/ })).toBeVisible();
  await expect(page.locator('.ws-items a', { hasText: 'Product launch' })).toBeVisible();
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
  const add = page.getByLabel('Add item').first();
  await add.fill('Record demo video');
  await add.press('Enter');
  const row = page.locator('.grid-row.item', { hasText: 'Record demo video' });
  await expect(row).toBeVisible();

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
  await expect(page.locator('.activity li', { hasText: 'Automation updated this item' })).toBeVisible();
  await page.getByLabel('Close panel').click();

  // Add a numbers column
  await page.getByLabel('Add column').first().click();
  await page.locator('.type-menu button', { hasText: 'Numbers' }).click();
  await expect(page.locator('.grid-row.head').first().locator('.col-head', { hasText: 'Numbers' })).toBeVisible();

  // Other views render
  await page.getByRole('tab', { name: 'Kanban' }).click();
  await expect(page.locator('.lane', { hasText: 'Done' }).locator('.card', { hasText: 'Record demo video' })).toBeVisible();
  await page.getByRole('tab', { name: 'Calendar' }).click();
  await expect(page.locator('.calendar')).toBeVisible();
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await expect(page.locator('.gantt-bar').first()).toBeVisible();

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

  // Admin sets the company goals that projects line up under
  await page.goto('/admin?tab=general');
  await page.getByLabel('New company goals').fill('Patient experience');
  await page.getByLabel('New company goals').press('Enter');
  await expect(page.locator('.chip-list li', { hasText: 'Patient experience' })).toBeVisible();

  // Project overview: details, health worked out from tasks, and a success measure
  await page.locator('.ws-items a', { hasText: 'Product launch' }).click();
  await page.getByRole('tab', { name: 'Overview' }).click();
  await expect(page.locator('.ov-health .health-pill')).toBeVisible();
  await expect(page.locator('.ov-stat', { hasText: 'Hours planned' })).toBeVisible();
  const goal = page.locator('.ov-card label', { hasText: 'Company goal' }).locator('input');
  await goal.fill('Patient experience');
  await goal.press('Enter');
  await page.getByRole('button', { name: 'Add measure' }).click();
  await page.getByLabel('What you will measure').fill('Clinics at standard');
  await page.getByLabel('Goal', { exact: true }).fill('90%');
  await page.getByLabel('Where it is now').fill('69%');
  await page.getByRole('button', { name: 'Save measure' }).click();
  await expect(page.locator('.ov-card tr', { hasText: 'Clinics at standard' })).toContainText('69%');
  await page.reload();
  await expect(page.locator('.ov-card tr', { hasText: 'Clinics at standard' })).toBeVisible();

  // Company view groups the project under its goal, and its counts filter the list
  await page.getByRole('link', { name: 'Company view' }).click();
  const goalBox = page.locator('.co-goal', { hasText: 'Patient experience' });
  await expect(goalBox.locator('.co-name', { hasText: 'Product launch' })).toBeVisible();
  await expect(goalBox).toContainText('Sign-ups in launch month');
  await expect(goalBox).toContainText('+1 more');
  await expect(page.locator('.co-attention')).toContainText('Stuck');
  await page.locator('.co-stat', { hasText: 'Tasks stuck' }).click();
  await expect(page.locator('.co-filter')).toContainText('Projects with stuck tasks');
  await goalBox.locator('.co-name', { hasText: 'Product launch' }).click();
  await expect(page.locator('.ov-card', { hasText: 'Success measures' })).toBeVisible();

  // My week: mark a task done, and flag one as stuck with a note
  await page.getByRole('link', { name: 'My week' }).click();
  await page.getByRole('button', { name: 'Mark Set up analytics events done' }).click();
  await expect(page.getByRole('dialog', { name: 'How long did it take?' })).toContainText('planned at 10 hours');
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('button', { name: 'Mark Set up analytics events done' })).toHaveCount(0);
  await page.getByRole('button', { name: "I'm stuck on Plan webinar" }).click();
  await page.getByLabel('What do you need?').fill('Waiting on budget');
  await page.getByRole('button', { name: 'Mark stuck' }).click();
  await expect(page.locator('.mw-row', { hasText: 'Plan webinar' })).toContainText('Blocked');
});

test('in-app dialogs, and handoffs between teams', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`ada-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  // Naming a new workspace happens in an in-app dialog, not a browser prompt
  page.on('dialog', () => { throw new Error('Browser dialog should not appear'); });
  await page.getByTitle('Add workspace').click();
  const dlg = page.getByRole('dialog', { name: 'New workspace' });
  await dlg.getByLabel('Workspace name').fill('Clinics');
  await dlg.getByRole('button', { name: 'Create' }).click();
  await expect(page.locator('.ws-name', { hasText: 'Clinics' })).toBeVisible();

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

  // The receiver confirms it from My week
  await page.getByRole('link', { name: 'My week' }).click();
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
});
