import { expect, test } from '@playwright/test';

const stamp = Date.now();

test('company time zone, and a status that means stuck whatever its name', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Full name').fill('Tess Admin');
  await page.getByLabel('Email').fill(`tess-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('/projects');
  expect((await page.request.post('/api/auth/claim-admin', { data: { code: 'test-setup-code-0123456789' } })).ok()).toBeTruthy();

  // The time zone is picked in Admin → General and reaches every page.
  await page.goto('/admin');
  await page.locator('.tabs').getByRole('button', { name: 'General' }).click();
  await page.getByLabel('Company time zone').selectOption('America/Chicago');
  await expect(page.getByText('Settings saved')).toBeVisible();
  expect((await (await page.request.get('/api/me')).json()).timeZone).toBe('America/Chicago');
  expect((await page.request.patch('/api/admin/settings', { data: { timeZone: 'Mars/Olympus' } })).status()).toBe(400);

  // An option renamed "On hold" can be marked as meaning stuck, and the mark is kept.
  const s = await (await page.request.patch('/api/admin/settings', { data: { statusLabels: [
    { id: 's_todo', label: 'Not started', color: '#9aa5b1' }, { id: 's_hold', label: 'On hold', color: '#e0505b', blocked: true },
    { id: 's_done', label: 'Done', color: '#1f9d6b', done: true }] } })).json();
  expect(s.statusLabels[1].blocked).toBe(true);
  await page.reload();
  await page.locator('.tabs').getByRole('button', { name: 'Dropdown lists' }).click();
  await expect(page.getByRole('checkbox', { name: 'Means stuck' }).nth(1)).toBeChecked();
  // Put the defaults back for anything that runs after.
  await page.request.patch('/api/admin/settings', { data: { timeZone: '', statusLabels: [
    { id: 's_todo', label: 'Not started', color: '#9aa5b1' }, { id: 's_doing', label: 'In progress', color: '#f2a93b' },
    { id: 's_stuck', label: 'Stuck', color: '#e0505b', blocked: true }, { id: 's_done', label: 'Done', color: '#1f9d6b', done: true }] } });
});
