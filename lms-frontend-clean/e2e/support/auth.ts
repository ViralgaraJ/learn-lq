import { expect, type Page } from '@playwright/test';

import { PASSWORD } from './api';

/** The confirm button the sign-in page shows at a "sign out the oldest device" limit. */
export const confirmDeviceSignOut = (page: Page) =>
  page.getByRole('button', { name: /^Sign out (\d+ devices )?& sign in$/ });

/**
 * Signs in through the login form and waits for the dashboard. At a "sign out the oldest
 * device" limit it accepts the suggested device(s), like a user pressing the button.
 */
export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/auth/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('button[type=submit]').click();
  await acceptDeviceLimit(page);
}

/**
 * After submitting the sign-in form: at a "sign out the oldest device" limit, accept the
 * suggested device(s), then wait for the dashboard.
 */
export async function acceptDeviceLimit(page: Page) {
  const confirm = confirmDeviceSignOut(page);
  await expect(async () => {
    if (await confirm.isVisible()) await confirm.click();
    await expect(page).toHaveURL(/\/dashboard\//, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

/** Fills and submits the login form without waiting for where it lands. */
export async function submitLogin(page: Page, email: string, password = PASSWORD, opts: { remember?: boolean } = {}) {
  if (!/\/auth\/login/.test(page.url())) await page.goto('/auth/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  if (opts.remember) await page.getByLabel('Keep me signed in').check();
  await page.locator('button[type=submit]').click();
}

/** The login form's error box. */
export const loginError = (page: Page) => page.getByText('Invalid email or password. Please try again.');

/** The page never scrolls sideways (a common mobile layout failure). */
export async function expectNoHorizontalScroll(page: Page) {
  const { doc, vw } = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
  expect(doc, 'page is wider than the screen').toBeLessThanOrEqual(vw);
}
