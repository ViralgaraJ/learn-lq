import { expect, test, type Page } from '@playwright/test';

import { apiLogin, USERS } from '../support/api';
import { login } from '../support/auth';

/**
 * Dashboard shortcuts land on the exact thing they name (the form, the filtered list,
 * the section), not just the page that contains it.
 */

/** The "Needs attention" card matching `text` (title + call to action), if today's data produced one. */
const attentionLink = (page: Page, text: RegExp) => page.getByRole('link').filter({ hasText: text });
const departmentFilter = (page: Page) => page.getByRole('combobox', { name: 'Filter by department' });

test.describe('Dashboard links', () => {
  test('NAV-01 HR "Add employee" opens the form, and a refresh does not reopen it', async ({ page }) => {
    await login(page, USERS.hrAcme);
    await page.goto('/dashboard/hr');
    await page.getByRole('link', { name: 'Add employee' }).click();

    await expect(page.getByRole('dialog', { name: 'Add employee' })).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard\/hr\/employees$/);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Employees' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('NAV-02 HR "Needs attention" links go to the at-risk list and the named team', async ({ page }) => {
    await login(page, USERS.hrAcme);
    await page.goto('/dashboard/hr');

    const investigate = attentionLink(page, /at risk.*Investigate$/);
    if (await investigate.count()) await expect(investigate).toHaveAttribute('href', '/dashboard/hr/analytics?focus=at-risk');
    const breakdown = attentionLink(page, /trails at.*View breakdown$/);
    if (await breakdown.count()) await expect(breakdown).toHaveAttribute('href', /\/dashboard\/hr\/analytics\?department=.+&focus=at-risk$/);

    // The destination itself, whether or not today's data shows those cards.
    const hr = await apiLogin(USERS.hrAcme);
    const roster: { department: string | null }[] = await (await hr.api.get('/analytics/filters')).json();
    const department = roster.find((e) => e.department)!.department!;

    await page.goto(`/dashboard/hr/analytics?department=${encodeURIComponent(department)}&focus=at-risk`);
    await expect(departmentFilter(page)).toHaveText(department);
    await expect(page.getByRole('heading', { name: 'Employees at risk' })).toBeInViewport();
    await expect(page.getByText(new RegExp(`· ${department}: completion`))).toBeVisible();

    // An unknown team falls back to everyone instead of an empty page.
    await page.goto('/dashboard/hr/analytics?department=No%20such%20team');
    await expect(departmentFilter(page)).toHaveText('All departments');
  });

  test('NAV-03 Admin "Needs attention" links open the matching filter', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto('/dashboard/admin');

    const invitations = attentionLink(page, /not accepted.*View invitations$/);
    if (await invitations.count()) await expect(invitations).toHaveAttribute('href', '/dashboard/admin/users?filter=invited');
    const inactive = attentionLink(page, /inactive compan.*Manage$/);
    if (await inactive.count()) await expect(inactive).toHaveAttribute('href', '/dashboard/admin/companies?filter=inactive');
    const investigate = attentionLink(page, /at risk.*Investigate$/);
    if (await investigate.count()) await expect(investigate).toHaveAttribute('href', '/dashboard/admin/analytics?focus=at-risk');

    await page.goto('/dashboard/admin/users?filter=invited');
    await expect(page.getByRole('tab', { name: /Invited/ })).toHaveAttribute('aria-selected', 'true');

    await page.goto('/dashboard/admin/companies?filter=inactive');
    await expect(page.getByRole('tab', { name: /Inactive/ })).toHaveAttribute('aria-selected', 'true');

    await page.goto('/dashboard/admin/analytics?focus=at-risk');
    await expect(page.getByRole('heading', { name: 'Employees at risk' })).toBeInViewport();
  });
});
