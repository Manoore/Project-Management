import { expect, test, type Page } from '@playwright/test';

const stamp = Date.now();

async function signUp(page: Page, name: string, email: string) {
  await page.goto('/signup');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-42');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('/projects');
}

test('only owners and admins delete, and deletes can be restored from the trash', async ({ browser }) => {
  const cleo = await (await browser.newContext()).newPage();
  const dee = await (await browser.newContext()).newPage();
  await signUp(cleo, 'Cleo Member', `cleo-${stamp}@example.com`);
  await signUp(dee, 'Dee Admin', `dee-${stamp}@example.com`);
  expect((await dee.request.post('/api/auth/claim-admin', { data: { code: 'test-setup-code-0123456789' } })).ok()).toBeTruthy();

  // Cleo makes a department and a project, so she owns that project. Dee (admin) adds one of her own there.
  const listed = (await (await dee.request.get('/api/admin')).json()).settings.departments as string[];
  await dee.request.patch('/api/admin/settings', { data: { departments: [...listed, `Trash test ${stamp}`] } });
  const ws = (await (await cleo.request.post('/api/workspaces', { data: { name: `Trash test ${stamp}` } })).json()).id as number;
  const mine = (await (await cleo.request.post('/api/boards', { data: { workspace_id: ws, name: `Cleo plan ${stamp}` } })).json()).id as number;
  const theirs = (await (await dee.request.post('/api/boards', { data: { workspace_id: ws, name: `Dee plan ${stamp}` } })).json()).id as number;
  const deeBoard = (await (await dee.request.get(`/api/boards/${theirs}`)).json());

  // A member can't delete someone else's project, a department, a column of someone else's project, or take over its ownership.
  expect((await cleo.request.delete(`/api/boards/${theirs}`)).status()).toBe(403);
  expect((await cleo.request.delete(`/api/workspaces/${ws}`)).status()).toBe(403);
  expect((await cleo.request.patch(`/api/workspaces/${ws}`, { data: { name: 'Renamed' } })).status()).toBe(403);
  expect((await cleo.request.patch(`/api/boards/${theirs}`, { data: { columns: deeBoard.board.columns.slice(1) } })).status()).toBe(403);
  expect((await cleo.request.patch(`/api/boards/${theirs}`, { data: { overview: { owner_id: null } } })).status()).toBe(403);
  // Nor can she see the delete buttons there.
  await cleo.goto(`/boards/${theirs}?view=overview`);
  await expect(cleo.getByText('Project owner')).toBeVisible();
  await expect(cleo.locator('.ov-danger')).toHaveCount(0);

  // She can delete her own project; it goes to the trash.
  await cleo.goto(`/boards/${mine}?view=overview`);
  await cleo.locator('.ov-danger').getByRole('button', { name: 'Delete project' }).click();
  await expect(cleo.locator('.modal')).toContainText('admin can restore it for 30 days');
  await cleo.locator('.modal').getByRole('button', { name: 'Delete' }).click();
  await cleo.waitForURL('/');
  expect((await cleo.request.get(`/api/boards/${mine}`)).status()).toBe(404);

  // Dee restores it from Admin → Trash, and the Activity log names who did what.
  await dee.goto('/admin');
  await dee.getByRole('button', { name: 'Trash', exact: true }).click();
  const row = dee.locator('tr', { hasText: `Cleo plan ${stamp}` });
  await expect(row).toContainText('Cleo Member');
  await row.getByRole('button', { name: 'Restore' }).click();
  await expect(dee.locator('.admin-body')).not.toContainText(`Cleo plan ${stamp}`);
  expect((await cleo.request.get(`/api/boards/${mine}`)).ok()).toBeTruthy();
  await dee.getByRole('button', { name: 'Activity log' }).click();
  await expect(dee.locator('tr', { hasText: `Deleted project "Cleo plan ${stamp}"` })).toContainText('Cleo Member');
  await expect(dee.locator('tr', { hasText: `Restored project "Cleo plan ${stamp}"` })).toContainText('Dee Admin');

  // A task with a subtask and an update comes back whole.
  const group = deeBoard.groups[0].id as number;
  const parent = (await (await dee.request.post('/api/items', { data: { board_id: theirs, group_id: group, name: 'Order signs' } })).json()).id as number;
  const child = (await (await dee.request.post('/api/items', { data: { board_id: theirs, group_id: group, name: 'Pick a vendor', parent_id: parent } })).json()).id as number;
  await dee.request.post(`/api/items/${parent}/updates`, { data: { body: 'Quote due Friday' } });
  expect((await cleo.request.delete(`/api/items/${parent}`)).ok()).toBeTruthy();
  expect((await dee.request.get(`/api/items/${child}`)).status()).toBe(404);
  const trash = await (await dee.request.get('/api/admin/trash')).json() as { id: number; name: string; kind: string }[];
  const entry = trash.find((t) => t.kind === 'tasks' && t.name === 'Order signs')!;
  expect((await cleo.request.post(`/api/admin/trash/${entry.id}`)).status()).toBe(403);
  expect((await dee.request.post(`/api/admin/trash/${entry.id}`)).ok()).toBeTruthy();
  const back = await (await dee.request.get(`/api/items/${parent}`)).json();
  expect(back.updates.map((u: { body: string }) => u.body)).toContain('Quote due Friday');
  expect((await (await dee.request.get(`/api/items/${child}`)).json()).item.parent_id).toBe(parent);

  // A subtask deleted on its own comes back into its parent's current phase, without people removed since.
  const later = (await (await dee.request.post(`/api/boards/${theirs}/groups`, { data: { title: 'Later on' } })).json()).id as number;
  const person = deeBoard.board.columns.find((c: { type: string }) => c.type === 'person').id as string;
  const gone = await (await browser.newContext()).newPage();
  await signUp(gone, 'Gil Leaving', `gil-${stamp}@example.com`);
  const gilId = (await (await gone.request.get('/api/me')).json()).user.id as number;
  const deeId = (await (await dee.request.get('/api/me')).json()).user.id as number;
  await dee.request.patch(`/api/items/${child}`, { data: { values: { [person]: [deeId, gilId] } } });
  expect((await dee.request.delete(`/api/items/${child}`)).ok()).toBeTruthy();
  await dee.request.patch(`/api/items/${parent}`, { data: { group_id: later } });
  expect((await dee.request.delete(`/api/admin/users/${gilId}`)).ok()).toBeTruthy();
  const sub = (await (await dee.request.get('/api/admin/trash')).json() as { id: number; name: string }[]).find((t) => t.name === 'Pick a vendor')!;
  expect((await dee.request.post(`/api/admin/trash/${sub.id}`)).ok()).toBeTruthy();
  const restored = (await (await dee.request.get(`/api/items/${child}`)).json()).item;
  expect(restored.group_id).toBe(later);
  expect(restored.values[person]).toEqual([deeId]);

  // An admin deletes the whole department, then brings it back with its projects.
  expect((await dee.request.delete(`/api/workspaces/${ws}`)).ok()).toBeTruthy();
  expect((await dee.request.get(`/api/boards/${theirs}`)).status()).toBe(404);
  const dept = (await (await dee.request.get('/api/admin/trash')).json() as { id: number; kind: string; name: string }[]).find((t) => t.kind === 'department')!;
  expect(dept.name).toBe(`Trash test ${stamp}`);
  expect((await dee.request.post(`/api/admin/trash/${dept.id}`)).ok()).toBeTruthy();
  expect((await dee.request.get(`/api/boards/${theirs}`)).ok()).toBeTruthy();
  expect((await dee.request.get(`/api/boards/${mine}`)).ok()).toBeTruthy();
});
