import { expect, test } from '@playwright/test';

import { USERS } from '../support/api';
import { login } from '../support/auth';

test.describe('Top bar on a desktop', () => {
  test('SHELL-02 the breadcrumb shows the path, and the bell and avatar are the same size', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto('/dashboard/admin/quizzes');
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(crumbs).toBeVisible();
    await expect(crumbs).toContainText('Admin');
    await expect(crumbs).toContainText('Quizzes');
    // The phone-only logo link is not shown next to the breadcrumb.
    await expect(page.getByRole('link', { name: 'Spaize Trans home' })).toBeHidden();

    const bell = (await page.locator('header button[aria-label^="Notifications"]').boundingBox())!;
    const avatar = (await page.locator('header button[aria-label="Open user menu"]').boundingBox())!;
    expect([Math.round(bell.width), Math.round(bell.height)]).toEqual([40, 40]);
    expect([Math.round(avatar.width), Math.round(avatar.height)]).toEqual([40, 40]);
  });
});
