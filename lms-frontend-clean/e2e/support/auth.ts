import { expect, type Page } from '@playwright/test';

import { PASSWORD } from './api';

/** Signs in through the login form and waits for the dashboard. */
export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/auth/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/dashboard\//);
}

/** The page never scrolls sideways (a common mobile layout failure). */
export async function expectNoHorizontalScroll(page: Page) {
  const { doc, vw } = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
  expect(doc, 'page is wider than the screen').toBeLessThanOrEqual(vw);
}
