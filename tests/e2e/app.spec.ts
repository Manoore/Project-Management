import { expect, test, type Page } from '@playwright/test';

const stamp = Date.now();

async function signUp(page: Page, name: string, email: string) {
  await page.goto('/signup');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct-horse-42');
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
  await page.getByLabel('Password').fill('correct-horse-42');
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
  await page.getByLabel('Password').fill('correct-horse-42');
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
  await page.getByLabel('Password').fill('correct-horse-42');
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
