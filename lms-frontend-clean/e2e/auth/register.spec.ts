import { expect, test, type Page } from '@playwright/test';

import { anonymous, apiLogin, USERS } from '../support/api';
import { login } from '../support/auth';

// The form's dropdowns are the app's own listbox (a hidden native <select> backs them).
const dropdown = (page: Page, name: string) => page.getByRole('combobox', { name });

/** Opens a dropdown and returns the labels it offers. */
async function optionsOf(page: Page, name: string): Promise<string[]> {
  await dropdown(page, name).click();
  const labels = (await page.getByRole('listbox').getByRole('option').allTextContents()).map((t) => t.trim());
  await page.keyboard.press('Escape');
  // Let the closing animation finish so the next open finds a single list.
  await expect(page.getByRole('listbox')).toHaveCount(0);
  return labels;
}

/**
 * Chooses an option with the keyboard. (Clicking an option can scroll the page to reach
 * it, and the dropdown closes on page scroll, so a pointer pick is flaky in a test.)
 */
async function pick(page: Page, name: string, label: string) {
  const labels = await optionsOf(page, name);
  const idx = labels.indexOf(label);
  expect(idx, `"${label}" is offered in ${name}`).toBeGreaterThanOrEqual(0);
  await dropdown(page, name).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Home');
  for (let i = 0; i < idx; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(dropdown(page, name)).toContainText(label);
}

test.describe('Sign-up form', () => {
  test('REG-01 the department list shows the chosen company’s own departments', async ({ page }) => {
    const anon = await anonymous();
    const companies: { id: string; name: string }[] = await (await anon.get('/auth/registration-companies')).json();
    const acme = companies.find((c) => c.name.startsWith('Acme'))!;
    const globex = companies.find((c) => c.name.startsWith('Globex'))!;
    const acmeDepts: string[] = await (await anon.get('/auth/registration-departments', { params: { companyId: acme.id } })).json();
    const globexDepts: string[] = await (await anon.get('/auth/registration-departments', { params: { companyId: globex.id } })).json();
    expect(acmeDepts.length, 'seeded Acme departments').toBeGreaterThan(0);

    await page.goto('/auth/register');
    const department = dropdown(page, 'Department');

    // Nothing to pick until a company is chosen.
    await expect(department).toBeDisabled();
    await expect(department).toContainText('Choose your company first');

    await pick(page, 'Company', acme.name);
    await expect(department).toBeEnabled();
    expect(await optionsOf(page, 'Department')).toEqual(['— Select your department —', ...acmeDepts]);
    await pick(page, 'Department', acmeDepts[0]);

    // Switching company swaps the list and clears the choice.
    await pick(page, 'Company', globex.name);
    await expect(page.locator('select[name=department]')).toHaveValue('');
    if (globexDepts.length) {
      await expect(department).toContainText('— Select your department —');
      expect(await optionsOf(page, 'Department')).toEqual(['— Select your department —', ...globexDepts]);
    } else {
      await expect(department).toBeDisabled();
    }
  });

  test('REG-02 an unknown company has no departments, and the endpoint needs no sign-in', async () => {
    const anon = await anonymous();
    const res = await anon.get('/auth/registration-departments', { params: { companyId: '00000000-0000-0000-0000-000000000000' } });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  test('REG-03 signing up with a department, or without one, both go through', async ({ page }) => {
    const admin = await apiLogin(USERS.admin);
    const stamp = Date.now();
    const withDept = `reg-dept-${stamp}@example.com`;
    const withoutDept = `reg-nodept-${stamp}@example.com`;

    const anon = await anonymous();
    const companies: { id: string; name: string }[] = await (await anon.get('/auth/registration-companies')).json();
    const acme = companies.find((c) => c.name.startsWith('Acme'))!;
    const acmeDepts: string[] = await (await anon.get('/auth/registration-departments', { params: { companyId: acme.id } })).json();

    for (const [email, dept] of [[withDept, acmeDepts[0]], [withoutDept, '']] as const) {
      // Leave the page first: reloading the same URL restores its scroll position, and that
      // late scroll closes an open dropdown.
      await page.goto('about:blank');
      await page.goto('/auth/register');
      await page.locator('input[name=fullName]').fill('Reg Test');
      await page.locator('input[name=email]').fill(email);
      await pick(page, 'Company', acme.name);
      await expect(dropdown(page, 'Department')).toBeEnabled();
      if (dept) await pick(page, 'Department', dept);
      await page.getByRole('button', { name: /Request Access/ }).click();
      await expect(page.getByText('Registration request submitted')).toBeVisible();
    }

    // The requests land with the department that was picked (and none for the other).
    const users: { email: string; department?: string | null }[] = await (await admin.api.get('/users')).json();
    expect(users.find((u) => u.email === withDept)?.department).toBe(acmeDepts[0]);
    expect(users.find((u) => u.email === withoutDept)?.department ?? null).toBeNull();
  });

  test('REG-04 the admin switch closes and reopens the sign-up page at once, with no separate save', async ({ page, browser }) => {
    const admin = await apiLogin(USERS.admin);
    const before = await (await admin.api.get('/settings')).json();
    if (!before.selfRegistrationEnabled) await admin.api.put('/settings', { data: { ...before, selfRegistrationEnabled: true } });
    const visitor = await browser.newContext({ baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000' });
    const signUp = await visitor.newPage();
    try {
      await login(page, USERS.admin);
      await page.goto('/dashboard/admin/settings');
      const toggle = page.getByRole('switch', { name: 'Allow self-registration' });
      await expect(toggle).toHaveAttribute('aria-checked', 'true');

      await toggle.click();
      await expect(page.getByRole('status').filter({ hasText: 'Saved. The sign-up page is closed.' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Save settings' })).toBeDisabled(); // nothing left to save
      await signUp.goto('/auth/register');
      await expect(signUp.getByText('Sign-up is currently closed')).toBeVisible();
      await expect(signUp.locator('form')).toHaveCount(0);

      // Still off after a reload: it was stored, not just shown.
      await page.reload();
      await expect(toggle).toHaveAttribute('aria-checked', 'false');

      await toggle.click();
      await expect(page.getByRole('status').filter({ hasText: 'Saved. The sign-up page is open.' })).toBeVisible();
      await signUp.goto('/auth/register');
      await expect(signUp.locator('input[name=email]')).toBeVisible();
    } finally {
      await visitor.close();
      await admin.api.put('/settings', { data: before });
    }
  });
});
