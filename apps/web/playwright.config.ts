import { defineConfig, devices } from '@playwright/test';

import { API_URL, CONTROL_URL, WEB_URL } from './e2e/urls';

const isCI = Boolean(process.env.CI);

/**
 * Runs the production build of this app against the real NestJS API, started with its CRM fake
 * and an outbox that the tests can read (apps/api/test/e2e-server.ts).
 */
export default defineConfig({
  testDir: 'e2e',
  // The tests share one API, and some compare its CRM calls before and after.
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: WEB_URL, trace: 'retain-on-failure' },
  projects: [
    { name: 'e2e', testMatch: '*.spec.ts', use: devices['Desktop Chrome'] },
    {
      name: 'screenshots',
      testMatch: 'screenshots.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1100, height: 520 } },
    },
  ],
  webServer: [
    {
      command: 'npx tsx test/e2e-server.ts',
      cwd: '../api',
      url: `${CONTROL_URL}/health`,
      env: { API_PORT: new URL(API_URL).port, CONTROL_PORT: new URL(CONTROL_URL).port },
    },
    {
      command: `npm run build && npm run start -- --port ${new URL(WEB_URL).port}`,
      url: WEB_URL,
      timeout: 180_000,
      env: { API_URL },
    },
  ],
});
