import { expect, test, type Browser, type Page } from '@playwright/test';

import { apiLogin, USERS, type Session } from '../support/api';
import { login } from '../support/auth';
import { sql } from '../support/stack';

// Plays the seeded 20-second sample videos, so like lesson-flow it needs Google Chrome
// (E2E_CHROMIUM). Each case stops partway, leaves in a different way, and comes back.
const AI = 'ai-business-grooming';
const COURSE_URL = `/dashboard/employee/series/${AI}`;
const TAKEN: string[] = [...Object.values(USERS), 'dilani.senanayake@globex.com', 'nimal.bandara@globex.com'];

const video = (page: Page) => page.locator('main video');
const currentTime = (page: Page) => video(page).evaluate((v: HTMLVideoElement) => v.currentTime);

/** Opens the course, presses play and lets it run for about `seconds`. Returns where it got to. */
async function watchFor(page: Page, seconds: number): Promise<number> {
  await page.goto(COURSE_URL);
  await expect(video(page)).toBeVisible();
  await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 20_000 }).toBeGreaterThan(0);
  const from = await currentTime(page);
  await video(page).click();
  await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  await expect.poll(() => currentTime(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(from + seconds);
  return currentTime(page);
}

/** Back on the course: the player says where it resumed, and starts there. */
async function expectResumedNear(page: Page, stoppedAt: number) {
  await page.goto(COURSE_URL);
  await expect(page.getByRole('status').filter({ hasText: 'Resumed at' })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => currentTime(page), { timeout: 20_000 }).toBeGreaterThan(0);
  const at = await currentTime(page);
  // The server keeps whole seconds; allow for the time between reading and leaving.
  expect(at, `resumed at ${at}s, stopped at ${stoppedAt}s`).toBeGreaterThanOrEqual(Math.floor(stoppedAt) - 1);
  expect(at).toBeLessThanOrEqual(stoppedAt + 1.5);
}

async function freshLogin(browser: Browser, email: string) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await login(page, email);
  return { ctx, page };
}

test.describe('Resume a lesson video', () => {
  test.describe.configure({ timeout: 120_000 });

  let admin: Session;
  let email: string;

  test.beforeAll(async () => {
    admin = await apiLogin(USERS.admin);
    // A spare employee with the AI course (the last one, so lesson-flow keeps its own).
    const users: { id: string; email: string; role: string; status: string }[] = await (await admin.api.get('/users')).json();
    const spares = users.filter((u) => u.role === 'EMPLOYEE' && u.status === 'ACTIVE' && !TAKEN.includes(u.email)).reverse();
    for (const u of spares) {
      const own = await apiLogin(u.email);
      const courses: { slug: string }[] = await (await own.api.get('/courses')).json();
      if (courses.some((c) => c.slug === AI)) { email = u.email; break; }
    }
    expect(email, 'a spare employee with the AI series').toBeTruthy();
    // The same spare is reused run after run: start each run from the beginning of the video.
    sql(`DELETE FROM video_progress WHERE user_id = (SELECT id FROM users WHERE email = '${email}');`);
  });

  test('EMP-17 closing the tab mid-video: next sign-in picks up where it stopped', async ({ browser }) => {
    const first = await freshLogin(browser, email);
    // Under the 8-second heartbeat, so only the save-on-close can record it.
    const stoppedAt = await watchFor(first.page, 5);
    await first.page.close({ runBeforeUnload: true });
    await new Promise((r) => setTimeout(r, 1500)); // let the closing request land
    await first.ctx.close();

    const again = await freshLogin(browser, email);
    await expectResumedNear(again.page, stoppedAt);
    await again.ctx.close();
  });

  test('EMP-18 signing out mid-video: next sign-in picks up where it stopped', async ({ browser }) => {
    const first = await freshLogin(browser, email);
    const stoppedAt = await watchFor(first.page, 3);
    await first.page.getByRole('button', { name: 'Open user menu' }).click();
    await first.page.getByRole('menuitem', { name: /sign out/i }).click();
    await expect(first.page).toHaveURL(/\/auth\/login/);
    await first.ctx.close();

    const again = await freshLogin(browser, email);
    await expectResumedNear(again.page, stoppedAt);
    await again.ctx.close();
  });

  test('EMP-19 leaving for another page mid-video, then "Start over" goes back to 0:00', async ({ browser }) => {
    const { ctx, page } = await freshLogin(browser, email);
    const stoppedAt = await watchFor(page, 3);
    await page.getByRole('link', { name: 'My Progress', exact: true }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/employee\/progress$/);

    await expectResumedNear(page, stoppedAt);
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect.poll(() => currentTime(page)).toBeLessThan(1);
    await expect(page.getByRole('status').filter({ hasText: 'Resumed at' })).toBeHidden();
    await ctx.close();
  });
});
