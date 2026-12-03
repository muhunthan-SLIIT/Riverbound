// Browser test (Playwright). It drives the real game in Chrome against the running app.
// Before running: start everything with `npm run dev` (server, worker and client), with puzzles in the database.
// Run: npm run test:e2e        (watch it play: npm run test:e2e -- --headed)
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 5 * 60_000, // the earning loop takes a while
  expect: { timeout: 15_000 },
  workers: 1, // one player at a time: the tests share the development database
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
});
