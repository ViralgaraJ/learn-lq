import { expect, test } from '@playwright/test';

import { apiLogin, USERS, type Session } from '../support/api';
import { login } from '../support/auth';

// Sarah has finished every lesson of the Self-Awareness course (seeded), quizzes included.
const SAF = 'self-awareness-foundation';

test.describe('Rewatching finished lessons (admin setting)', () => {
  let admin: Session;
  let before: Record<string, unknown>;

  test.beforeAll(async () => {
    admin = await apiLogin(USERS.admin);
    before = await (await admin.api.get('/settings')).json();
  });

  test.afterAll(async () => {
    await admin.api.put('/settings', { data: before });
  });

  test('EMP-25 with rewatching off, a finished lesson shows as finished and its video is refused', async ({ page }) => {
    await admin.api.put('/settings', { data: { ...before, allowRewatchCompleted: false } });

    const playback = page.waitForResponse((r) => /\/videos\/1\/playback/.test(r.url()));
    await login(page, USERS.sarah);
    await page.goto(`/dashboard/employee/courses/${SAF}`);
    expect((await playback).status()).toBe(403);
    await expect(page.getByText('You’ve finished this lesson').or(page.getByText("You've finished this lesson"))).toBeVisible();
    await expect(page.locator('main video')).toHaveCount(0);
  });

  test('EMP-26 with rewatching on (the default), a finished lesson plays again', async ({ page }) => {
    await admin.api.put('/settings', { data: { ...before, allowRewatchCompleted: true } });

    const playback = page.waitForResponse((r) => /\/videos\/1\/playback/.test(r.url()));
    await login(page, USERS.sarah);
    await page.goto(`/dashboard/employee/courses/${SAF}`);
    expect((await playback).status()).toBe(200);
    await expect(page.locator('main video')).toBeVisible();
  });
});
