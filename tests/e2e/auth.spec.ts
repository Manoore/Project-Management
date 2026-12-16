import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { Client } from 'pg';

const stamp = Date.now();

async function db<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try { return (await c.query(sql, params)).rows as T[]; } finally { await c.end(); }
}

function oldHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

test('a login from the previous app signs in and is carried over', async ({ page }) => {
  const email = `legacy-${stamp}@example.com`;
  await db('CREATE TABLE IF NOT EXISTS employees (id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, display_name TEXT, active BOOLEAN NOT NULL DEFAULT TRUE)');
  await db('CREATE TABLE IF NOT EXISTS password_accounts (email TEXT PRIMARY KEY, employee_name TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL)');
  await db('INSERT INTO employees (name, display_name) VALUES ($1, $2)', [`legacy${stamp}`, 'Lena Legacy']);
  await db('INSERT INTO password_accounts (email, employee_name, password_hash) VALUES ($1, $2, $3)', [email, `legacy${stamp}`, oldHash('old-password-1')]);

  // Signing up again with that email is refused, so nobody can claim it.
  await page.goto('/signup');
  await page.getByLabel('Full name').fill('Someone Else');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('whatever-123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('.form-error')).toContainText('previous site');

  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('.form-error')).toContainText('incorrect');

  await page.getByLabel('Password', { exact: true }).fill('old-password-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');
  await expect(page.getByRole('heading', { name: /Lena/ })).toBeVisible();

  // Once an admin removes the person, the old login can't bring the account back.
  await db('INSERT INTO wm_revoked_emails (email) VALUES ($1)', [email]);
  await db('DELETE FROM wm_users WHERE email = $1', [email]);
  await page.goto('about:blank');
  await page.context().clearCookies();
  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('old-password-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('.form-error')).toContainText('incorrect');
});

test('show password toggle, change password, and reset link', async ({ page }) => {
  const email = `pw-${stamp}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('Full name').fill('Pat Password');
  await page.getByLabel('Email').fill(email);
  const pw = page.getByLabel('Password', { exact: true });
  await pw.fill('first-pass-1');
  await expect(pw).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(pw).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('/projects');

  // Change password from the account menu
  await page.locator('.side-user').click();
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByLabel('Current password').fill('first-pass-1');
  await page.getByLabel('New password', { exact: true }).fill('second-pass-2');
  await page.getByLabel('Confirm new password').fill('second-pass-2');
  await page.locator('.modal').getByRole('button', { name: 'Change password' }).click();
  await expect(page.locator('.modal')).toHaveCount(0);

  // Choose how notifications arrive by email
  await page.locator('.side-user').click();
  await page.getByRole('button', { name: 'Email notifications' }).click();
  await expect(page.getByLabel('Company default (off)')).toBeChecked();
  await page.getByLabel('Once a day, as a summary').check();
  await page.locator('.modal').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.modal')).toHaveCount(0);
  expect((await db<{ email_pref: string }>('SELECT email_pref FROM wm_users WHERE email = $1', [email]))[0].email_pref).toBe('daily');

  // Reset through a one-time link
  const [{ id }] = await db<{ id: number }>('SELECT id FROM wm_users WHERE email = $1', [email]);
  const token = randomBytes(32).toString('base64url');
  await db("INSERT INTO wm_password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 hour')",
    [createHash('sha256').update(token).digest('hex'), id]);
  await page.goto('about:blank');
  await page.context().clearCookies();
  await page.goto(`/reset?token=${token}`);
  await page.getByLabel('New password', { exact: true }).fill('third-pass-3');
  await page.getByLabel('Confirm new password').fill('third-pass-3');
  await page.getByRole('button', { name: 'Save and sign in' }).click();
  await page.waitForURL('/');

  // The link only works once
  await page.goto('about:blank');
  await page.context().clearCookies();
  await page.goto(`/reset?token=${token}`);
  await page.getByLabel('New password', { exact: true }).fill('fourth-pass-4');
  await page.getByLabel('Confirm new password').fill('fourth-pass-4');
  await page.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(page.locator('.form-error')).toContainText('expired or was already used');

  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('third-pass-3');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  // Only the workspace owner can make reset links for others
  const r = await page.request.post('/api/auth/reset-link', { data: { user_id: id } });
  expect(r.status()).toBe(403);
  await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveCount(0);
});
