import { expect, test } from '@playwright/test';

import { apiLogin, USERS } from '../support/api';
import { login } from '../support/auth';

test.describe('Sign-in and navigation', () => {
  test('EMP-01 wrong password is refused with a clear message', async ({ page }) => {
    await page.goto('/auth/login');
    await page.locator('input[type=email]').fill(USERS.sarah);
    await page.locator('input[type=password]').fill('not-the-password');
    await page.locator('button[type=submit]').click();
    await expect(page.getByText('Invalid email or password')).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('EMP-02 an employee lands on their current course after signing in', async ({ page }) => {
    await login(page, USERS.sarah);
    await expect(page).toHaveURL(/\/dashboard\/employee\/courses\/[a-z-]+$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('EMP-03 the menu reaches every employee page', async ({ page }) => {
    await login(page, USERS.sarah);
    for (const [name, url, heading] of [
      ['My Courses', '/dashboard/employee/courses', 'My Courses'],
      ['My Progress', '/dashboard/employee/progress', 'My Progress'],
      ['Notifications', '/dashboard/employee/notifications', 'Notifications'],
    ] as const) {
      await page.getByRole('link', { name, exact: true }).first().click();
      await expect(page).toHaveURL(new RegExp(`${url}$`));
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    }
  });

  test('EMP-04 employees cannot open HR or admin pages', async ({ page }) => {
    await login(page, USERS.sarah);
    for (const path of ['/dashboard/hr', '/dashboard/hr/employees', '/dashboard/admin', '/dashboard/admin/users']) {
      await page.goto(path);
      await expect(page, `${path} should bounce back`).toHaveURL(/\/dashboard\/employee/);
    }
  });

  test('EMP-05 a course that does not exist shows a friendly 404', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/courses/no-such-course');
    await expect(page.getByText('Page not found')).toBeVisible();
    await page.getByRole('link', { name: 'Back to dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard\/employee/);
  });

  test('EMP-06 signing in on a second device signs the first one out, with a reason', async ({ page }) => {
    await login(page, USERS.priya);
    await apiLogin(USERS.priya, 'e2e-second-device');
    // The first device's next request is refused and it is sent to sign in again.
    // The redirect to sign-in can interrupt the navigation itself, which is fine.
    await page.goto('/dashboard/employee/progress').catch(() => undefined);
    await expect(page).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
    await expect(page.getByText(/signed in on another device|another device/i)).toBeVisible();
  });

  test('EMP-08 after too many wrong passwords the form says the account is paused', async ({ page }) => {
    const email = 'dilani.senanayake@globex.com'; // not used by other tests
    await page.goto('/auth/login');
    for (let i = 0; i < 6; i++) {
      await page.locator('input[type=email]').fill(email);
      await page.locator('input[type=password]').fill(`wrong-${i}`);
      await page.locator('button[type=submit]').click();
      await expect(page.locator('button[type=submit]')).toBeEnabled();
    }
    await expect(page.getByText(/Too many failed sign-in attempts/)).toBeVisible();
  });

  test('EMP-07 signing out ends the session', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.getByRole('button', { name: /sign out/i }).first().click();
    await expect(page).toHaveURL(/\/auth\/login/);
    await page.goto('/dashboard/employee/courses');
    await expect(page).toHaveURL(/\/auth\/login/);
  });
});
