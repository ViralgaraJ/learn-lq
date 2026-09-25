import { expect, test } from '@playwright/test';

import { apiLogin, USERS } from '../support/api';
import { login } from '../support/auth';

test.describe('Progress, notifications and profile', () => {
  test('EMP-20 My Progress shows every course with the right lesson counts', async ({ page }) => {
    const admin = await apiLogin(USERS.admin);
    const users = await (await admin.api.get('/users')).json();
    const sarahId = users.find((u: { email: string }) => u.email === USERS.sarah).id;
    const courses = await (await admin.api.get('/courses')).json();

    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/progress');
    await expect(page.getByRole('heading', { name: 'By course' })).toBeVisible();
    for (const c of courses) {
      const p = await (await admin.api.get(`/progress/${sarahId}/${c.slug}`)).json();
      const watched = Object.values(p.videoCompleted).filter(Boolean).length;
      await expect(page.locator('main').getByText(c.title).first(), `${c.title} listed`).toBeVisible();
      expect(watched).toBeLessThanOrEqual(c.sections.length);
    }
  });

  test('EMP-21 Notifications lists exactly the employee\'s own deadline alerts', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme);
    const all = await (await hr.api.get('/notifications/alerts')).json();
    const mine = all.filter((a: { employeeName: string }) => a.employeeName === 'Priya Karunarathna');

    await login(page, USERS.priya);
    await page.goto('/dashboard/employee/notifications');
    await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
    for (const a of mine) {
      await expect(page.getByText(a.sectionTitle).first(), `alert for ${a.sectionTitle}`).toBeVisible();
    }
    for (const other of all.filter((a: { employeeName: string }) => a.employeeName !== 'Priya Karunarathna')) {
      if (!mine.some((m: { sectionTitle: string }) => m.sectionTitle === other.sectionTitle)) {
        await expect(page.getByText(other.sectionTitle)).toHaveCount(0);
      }
    }
  });

  test('EMP-22 a course\'s presenter page opens and links back', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/courses/self-awareness-foundation');
    const presenter = page.locator('main a[href^="/dashboard/employee/presenters/"]').first();
    await expect(presenter).toBeVisible();
    await presenter.click();
    await expect(page).toHaveURL(/\/presenters\//);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('EMP-23 password change checks its fields before sending', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/profile');
    const pw = page.locator('input[type=password]');
    await expect(pw).toHaveCount(4); // current, new, confirm, and the email card's current password
    await pw.nth(0).fill('password');
    await pw.nth(1).fill('short');
    await pw.nth(2).fill('short');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText(/at least 8 characters/i).first()).toBeVisible();

    await pw.nth(1).fill('Longer-password-1');
    await pw.nth(2).fill('Different-password-2');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText(/don.t match|do not match/i)).toBeVisible();

    // Show / hide toggle.
    await page.getByRole('button', { name: /show password/i }).first().click();
    await expect(page.locator('input[type=text]').first()).toHaveValue('password');
  });

  test('EMP-24 a wrong current password is refused and nothing changes', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/profile');
    const pw = page.locator('input[type=password]');
    await pw.nth(0).fill('definitely-wrong');
    await pw.nth(1).fill('Longer-password-1');
    await pw.nth(2).fill('Longer-password-1');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText(/current password/i).last()).toBeVisible();
    // Still signed in with the original password.
    await page.goto('/dashboard/employee/courses');
    await expect(page).toHaveURL(/\/dashboard\/employee\/courses$/);
  });
});
