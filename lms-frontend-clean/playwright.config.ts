import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests: a real browser against a running frontend + backend, on a freshly
 * seeded database (SEED_ENABLED=true). See e2e/README.md for the test-case catalogue.
 *
 *   E2E_BASE_URL   frontend (default http://localhost:3000)
 *   E2E_API_URL    backend  (default http://localhost:8081)
 *   E2E_CHROMIUM   optional path to a Chromium binary (otherwise `npx playwright install chromium`)
 */
const chromium = process.env.E2E_CHROMIUM;

export default defineConfig({
  testDir: './e2e',
  // Tests sign demo employees in and out, and employees may only be signed in on one
  // device at a time, so they run one after another.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // e2e-results.json feeds e2e/support/update-qa-csv.mjs (marks the QA spreadsheet).
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }], ['json', { outputFile: 'e2e-results.json' }]],
  outputDir: 'e2e-results',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    navigationTimeout: 60_000,
    launchOptions: chromium ? { executablePath: chromium } : undefined,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /mobile\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts/ },
  ],
});
