import { expect, test, type Page } from '@playwright/test';

import { USERS } from '../support/api';
import { expectNoHorizontalScroll, login } from '../support/auth';

// Runs in the "mobile" project (Pixel 7 viewport).

const ROLES = [
  { role: 'admin', email: USERS.admin, pages: ['/dashboard/admin', '/dashboard/admin/users', '/dashboard/admin/quizzes'] },
  { role: 'HR', email: USERS.hrAcme, pages: ['/dashboard/hr', '/dashboard/hr/employees', '/dashboard/hr/quizzes'] },
  { role: 'employee', email: USERS.ravindu, pages: ['/dashboard/employee/series', '/dashboard/employee/progress', '/dashboard/employee/profile'] },
];

async function box(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  expect(b, `${selector} is on screen`).not.toBeNull();
  return b!;
}

/** The top bar's three buttons are the same 40×40 square, and the breadcrumb gives way to the logo. */
async function expectPhoneTopBar(page: Page) {
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Spaize Trans home' })).toBeVisible();
  for (const sel of [
    'header button[aria-label="Open navigation"]',
    'header button[aria-label^="Notifications"]',
    'header button[aria-label="Open user menu"]',
  ]) {
    const b = await box(page, sel);
    expect(Math.round(b.width), `${sel} width`).toBe(40);
    expect(Math.round(b.height), `${sel} height`).toBe(40);
  }
}

/** The shell is exactly the screen's height and the end of the page scrolls fully into view. */
async function expectBottomReachable(page: Page) {
  const r = await page.evaluate(async () => {
    const main = document.querySelector('main')!;
    main.scrollTop = main.scrollHeight;
    await new Promise((res) => setTimeout(res, 300));
    const content = main.firstElementChild!.getBoundingClientRect();
    const shell = main.closest('.flex.overflow-hidden') as HTMLElement | null;
    return {
      vh: window.innerHeight,
      shellH: shell?.getBoundingClientRect().height ?? -1,
      contentBottom: content.bottom,
      mainBottom: main.getBoundingClientRect().bottom,
      docScroll: document.scrollingElement!.scrollHeight - window.innerHeight,
    };
  });
  expect(Math.round(r.shellH), 'shell is as tall as the screen').toBe(r.vh);
  expect(r.docScroll, 'the page itself never scrolls (the top bar stays put)').toBeLessThanOrEqual(0);
  expect(r.contentBottom, 'last content is above the bottom of the screen').toBeLessThanOrEqual(r.mainBottom);
  // The top bar is still on screen after scrolling to the end.
  await expect(page.locator('header').filter({ has: page.getByRole('button', { name: 'Open navigation' }) })).toBeInViewport();
}

test.describe('App shell on a phone', () => {
  for (const { role, email, pages } of ROLES) {
    test(`SHELL-01 ${role}: top bar buttons match, no breadcrumb, and every page scrolls to its end`, async ({ page }) => {
      await login(page, email);
      for (const path of pages) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await expectNoHorizontalScroll(page);
        await expectPhoneTopBar(page);
        await expectBottomReachable(page);
      }
      // The menu is reachable from any page.
      await page.getByRole('button', { name: 'Open navigation' }).click();
      await expect(page.getByRole('button', { name: /sign out/i }).last()).toBeInViewport();
    });
  }

  test('QUIZ-M1 the admin quiz editor fits a phone: nothing spills out of a question, Save stays in reach', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto('/dashboard/admin/quizzes');
    const href = await page.locator('main a[href^="/dashboard/admin/quizzes/"]:not([href$="/new"])').first().getAttribute('href');
    await page.goto(href!);
    await expect(page.getByRole('heading', { name: 'Questions' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoHorizontalScroll(page);

    const save = page.getByRole('button', { name: 'Save changes' }).last();
    await expect(save).toBeInViewport();

    const cards = page.locator('main form ul > li');
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      await card.scrollIntoViewIfNeeded();
      const cardBox = (await card.boundingBox())!;
      const controls = card.locator('input:not([type=radio]):not([type=checkbox]), textarea, button');
      for (let j = 0; j < (await controls.count()); j++) {
        const b = await controls.nth(j).boundingBox();
        if (!b) continue;
        expect(b.x, `question ${i + 1} control ${j + 1} starts inside its card`).toBeGreaterThanOrEqual(cardBox.x - 0.5);
        expect(b.x + b.width, `question ${i + 1} control ${j + 1} ends inside its card`).toBeLessThanOrEqual(cardBox.x + cardBox.width + 0.5);
      }
      // Answer fields keep a usable width.
      const answers = card.locator('input[aria-label^="Option "]:not([aria-label$="is correct"])');
      for (let j = 0; j < (await answers.count()); j++) {
        expect((await answers.nth(j).boundingBox())!.width, `question ${i + 1} answer ${j + 1} width`).toBeGreaterThan(150);
      }
      // Save is still on screen wherever the admin has scrolled to.
      await expect(save).toBeInViewport();
    }
  });
});
