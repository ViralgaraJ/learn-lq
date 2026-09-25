import { expect, test } from '@playwright/test';

import { USERS } from '../support/api';
import { expectNoHorizontalScroll, login } from '../support/auth';

// Runs in the "mobile" project (Pixel 7 viewport).
test.describe('Employee site on a phone', () => {
  test('EMP-30 every page fits the screen and the menu works', async ({ page }) => {
    await login(page, USERS.sarah);
    for (const path of [
      '/dashboard/employee/courses',
      '/dashboard/employee/courses/self-awareness-foundation',
      '/dashboard/employee/progress',
      '/dashboard/employee/notifications',
      '/dashboard/employee/profile',
    ]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expectNoHorizontalScroll(page);
    }
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('link', { name: 'My Progress', exact: true }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/employee\/progress$/);
  });
});
