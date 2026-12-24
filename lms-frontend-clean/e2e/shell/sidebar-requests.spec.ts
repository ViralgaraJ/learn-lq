import { expect, test, type Page } from '@playwright/test';

import { USERS } from '../support/api';
import { login } from '../support/auth';

// A15: the shell draws two sidebars (desktop rail + mobile drawer). Their badge counts
// are loaded once and shared, so each count request goes out once per page load.

const COUNTS = [
  '/access-requests/count',
  '/feedback/new-count',
  '/audit/hr/count',
  '/seats/requests/pending-count',
];

/** How many browser requests hit each count endpoint while {@code path} loads. */
async function countRequests(page: Page, path: string, endpoints: string[]) {
  const seen = new Map(endpoints.map((e) => [e, 0]));
  const onRequest = (url: string) => {
    for (const e of endpoints) if (new URL(url).pathname.endsWith(e)) seen.set(e, (seen.get(e) ?? 0) + 1);
  };
  page.on('request', (r) => onRequest(r.url()));
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  return seen;
}

test('admin: each sidebar count is requested once per page load', async ({ page }) => {
  await login(page, USERS.admin);
  const seen = await countRequests(page, '/dashboard/admin/companies', COUNTS);
  for (const e of COUNTS) expect(seen.get(e), e).toBe(1);
});

test('HR: the access-request count is requested once per page load', async ({ page }) => {
  await login(page, USERS.hrAcme);
  const seen = await countRequests(page, '/dashboard/hr/employees', ['/access-requests/count']);
  expect(seen.get('/access-requests/count')).toBe(1);
});
