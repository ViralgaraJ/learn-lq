import { expect, test, type Page } from '@playwright/test';

import { apiLogin, USERS, type Session } from '../support/api';
import { submitLogin } from '../support/auth';
import { createEmployee, reopenBrowser, type NewEmployee } from '../support/staff';

/**
 * Coming back to the course: signing in again (after signing out or closing the browser)
 * opens the learner's next lesson, and a half-watched video continues where they stopped.
 *
 * Plays the seeded 20-second sample clips, so it needs Google Chrome (E2E_CHROMIUM).
 */

interface CourseSummary { slug: string; phase: number; sections: { id: number; title: string }[] }

const video = (page: Page) => page.locator('main video');

async function signIn(page: Page, emp: NewEmployee) {
  await submitLogin(page, emp.email, emp.password);
  await expect(page).toHaveURL(/\/dashboard\/employee\/courses\/[^/]+$/);
}

/** Presses play and lets the lesson run for about `seconds`. */
async function watchFor(page: Page, seconds: number) {
  await expect(video(page)).toBeVisible();
  await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 20_000 }).toBeGreaterThan(0);
  await video(page).evaluate((v: HTMLVideoElement) => { v.muted = true; });
  await video(page).click();
  await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 30_000 })
    .toBeGreaterThanOrEqual(seconds);
}

/** Where the video opened once its stream is ready. */
async function openedAt(page: Page): Promise<number> {
  await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 20_000 }).toBeGreaterThan(0);
  return video(page).evaluate((v: HTMLVideoElement) => v.currentTime);
}

test.describe('Continue where you left off', () => {
  test.describe.configure({ timeout: 150_000 });

  let hr: Session;
  let admin: Session;

  test.beforeAll(async () => {
    hr = await apiLogin(USERS.hrAcme);
    admin = await apiLogin(USERS.admin);
  });

  /** A new employee with every lesson released, and the course they should start with. */
  async function newLearner(label: string) {
    const emp = await createEmployee(hr, label);
    const start = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
    expect((await admin.api.put(`/schedules/${emp.id}`, { data: { programStartDate: start } })).ok()).toBe(true);
    // Same company, so HR sees the same courses and quizzes the learner gets.
    const courses: CourseSummary[] = await (await hr.api.get('/courses')).json();
    const first = [...courses].sort((a, b) => a.phase - b.phase)[0];
    return { emp, first };
  }

  test('RES-01 signing out mid-video and back in reopens the lesson where it stopped', async ({ page }) => {
    const { emp, first } = await newLearner('resume-signout');
    await signIn(page, emp);
    await expect(page).toHaveURL(new RegExp(`/courses/${first.slug}$`));
    await expect(page.getByText(first.sections[0].title).first()).toBeVisible();

    await watchFor(page, 8);
    // Signed out while still playing: the position is saved before the sign-in ends.
    await page.getByRole('button', { name: 'Sign Out' }).first().click();
    await expect(page).toHaveURL(/\/auth\/login/);

    await signIn(page, emp);
    await expect(page).toHaveURL(new RegExp(`/courses/${first.slug}$`));
    const at = await openedAt(page);
    expect(at, 'opens near where it stopped').toBeGreaterThanOrEqual(6);
    await expect(page.getByText(/Resumed at 0:0\d/)).toBeVisible();

    await page.getByRole('button', { name: 'Start over' }).click();
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.currentTime)).toBeLessThan(1);
    await expect(page.getByText(/Resumed at/)).toHaveCount(0);
  });

  test('RES-02 closing the browser mid-video and signing in again resumes it', async ({ browser }) => {
    const { emp } = await newLearner('resume-close');
    let context = await browser.newContext({ baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000' });
    const page = await context.newPage();
    await signIn(page, emp);
    await watchFor(page, 8);

    // Closing runs the page's unload handlers, as when the window is closed.
    await page.close({ runBeforeUnload: true });
    context = await reopenBrowser(browser, context);
    const again = await context.newPage();
    await again.goto('/dashboard');
    await expect(again).toHaveURL(/\/auth\/login/); // not kept signed in: the browser close ended it
    await signIn(again, emp);
    expect(await openedAt(again), 'opens near where it stopped').toBeGreaterThanOrEqual(6);
    await context.close();
  });

  test('RES-03 after finishing a lesson, signing in opens what comes next', async ({ page }) => {
    const { emp, first } = await newLearner('resume-next');
    const quizzes: { sectionId: number }[] = await (await hr.api.get(`/quizzes?courseSlug=${first.slug}`)).json();
    const lesson1HasQuiz = quizzes.some((q) => q.sectionId === first.sections[0].id);

    await signIn(page, emp);
    await watchFor(page, 1);
    await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.ended), { timeout: 45_000 }).toBe(true);
    await page.getByRole('button', { name: 'Sign Out' }).first().click();
    await expect(page).toHaveURL(/\/auth\/login/);

    await signIn(page, emp);
    await expect(page).toHaveURL(new RegExp(`/courses/${first.slug}$`));
    if (lesson1HasQuiz) {
      // The video is done but its quiz isn't: that's the next step, so the quiz is open.
      await expect(page.getByText(first.sections[0].title).first()).toBeVisible();
      await expect(page.getByText('Finish the video to unlock this lesson\'s quiz.')).toHaveCount(0);
      expect(await openedAt(page), 'a finished video starts from the beginning').toBeLessThan(1);
    } else {
      await expect(page.locator('main').getByText(first.sections[1].title).first()).toBeVisible();
    }
  });
});
