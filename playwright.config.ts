import { defineConfig, devices } from '@playwright/test';

// Needs a disposable PostgreSQL database in DATABASE_URL and a production build (npm run build).
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60000,
  use: { baseURL: 'http://localhost:3150', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  reporter: [['list'], ['html', { open: 'never' }]],
  projects: [{
    name: 'chromium',
    use: {
      ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 },
      // Optional: point at a preinstalled Chromium instead of the bundled one.
      launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
    },
  }],
  webServer: {
    command: 'npx next start -p 3150',
    url: 'http://localhost:3150/signin',
    reuseExistingServer: false,
    timeout: 120000,
    env: { LOOM_INSECURE_COOKIES: '1', ADMIN_SETUP_CODE: 'test-setup-code-0123456789' },
  },
});
