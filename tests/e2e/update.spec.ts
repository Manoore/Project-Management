import { expect, test } from '@playwright/test';

const stamp = Date.now();

test('a page left open during an update reloads itself, and other crashes say what went wrong', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Full name').fill('Uma Update');
  await page.getByLabel('Email').fill(`uma-${stamp}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('/projects');
  const me = await (await page.request.get('/api/me')).json();
  let ws = me.workspaces[0]?.id as number | undefined;
  ws ??= (await (await page.request.post('/api/workspaces', { data: { name: `Update ${stamp}` } })).json()).id as number;
  const board = (await (await page.request.post('/api/boards', { data: { workspace_id: ws, name: `Update plan ${stamp}` } })).json()).id as number;

  // The files of the version this tab started with are gone until the page is loaded afresh.
  let gone = true, refused = 0;
  await page.route('**/_next/static/chunks/**', (r) => { if (gone) { refused++; return r.fulfill({ status: 404, body: '' }); } return r.continue(); });
  gone = false;
  await page.goto('/help');
  await expect(page.getByRole('link', { name: 'My projects' })).toBeVisible();
  gone = true;
  page.on('request', (r) => { if (r.isNavigationRequest()) gone = false; });
  await page.evaluate((id) => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push(`/boards/${id}`), board);
  await expect(page.getByRole('heading', { name: `Update plan ${stamp}` })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Table' })).toBeVisible();
  expect(refused).toBeGreaterThan(0);

  // A crash that is not about an update keeps the sidebar, names the problem and does not reload by itself.
  await page.route(`**/api/boards/${board}`, async (r) => {
    const res = await r.fetch(); const d = await res.json();
    d.items[0].values = null;
    await r.fulfill({ response: res, json: d });
  });
  await page.goto(`/boards/${board}`);
  await expect(page.getByRole('heading', { name: 'This page hit a problem' })).toBeVisible();
  await expect(page.getByText(/^Details: .*null/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'My projects' })).toBeVisible();
});
