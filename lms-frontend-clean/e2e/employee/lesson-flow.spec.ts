import { expect, test, type Page } from '@playwright/test';

import { apiLogin, USERS, type Session } from '../support/api';
import { login } from '../support/auth';

// Plays the seeded 20-second sample videos for real, so it needs a browser that can
// decode H.264 (Google Chrome via E2E_CHROMIUM; Playwright's own Chromium cannot).
const AI = 'ai-business-grooming';
// Accounts other specs use, including the two the lockout tests pause with wrong passwords.
const E2E_EMAILS: string[] = [...Object.values(USERS), 'dilani.senanayake@globex.com', 'nimal.bandara@globex.com'];

/** Clicks play and waits for the lesson video to reach its end. */
async function watchToEnd(page: Page) {
  const video = page.locator('main video');
  await expect(video).toBeVisible();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 20_000 }).toBeGreaterThan(0);
  // A real click, like the learner pressing play (browsers block unprompted sound).
  await video.click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.ended), { timeout: 45_000 }).toBe(true);
}

async function isPlaying(page: Page) {
  return page.locator('main video').evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0);
}

test.describe('Lesson flow', () => {
  test.describe.configure({ timeout: 150_000 });

  let admin: Session;
  let email: string;
  let quizId: string;

  test.beforeAll(async () => {
    admin = await apiLogin(USERS.admin);
    // An employee none of the other specs use, who has the AI course, with every lesson released.
    const users: { id: string; email: string; role: string; status: string }[] = await (await admin.api.get('/users')).json();
    let emp: (typeof users)[number] | undefined;
    for (const u of users.filter((x) => x.role === 'EMPLOYEE' && x.status === 'ACTIVE' && !E2E_EMAILS.includes(x.email))) {
      const own = await apiLogin(u.email);
      const courses: { slug: string }[] = await (await own.api.get('/courses')).json();
      if (courses.some((c) => c.slug === AI)) { emp = u; break; }
    }
    expect(emp, 'a spare employee with the AI course in the seed data').toBeTruthy();
    email = emp!.email;
    const start = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
    const sched = await admin.api.put(`/schedules/${emp!.id}`, { data: { programStartDate: start } });
    expect(sched.ok(), await sched.text()).toBe(true);

    // Lesson 1 already has a quiz; lesson 2 gets one so the flow passes through two quizzes.
    const created = await admin.api.post('/quizzes', {
      data: {
        courseSlug: AI, sectionId: 2, title: 'E2E Lesson 2 Check', passingScorePct: 100,
        questions: [{
          id: 'e2e-q1', text: 'Which answer is right?', type: 'single',
          options: [
            { id: 'e2e-o1', text: 'The right answer', correct: true },
            { id: 'e2e-o2', text: 'A wrong answer', correct: false },
          ],
        }],
      },
    });
    expect(created.ok(), await created.text()).toBe(true);
    quizId = (await created.json()).id;
  });

  test.afterAll(async () => {
    if (quizId) await admin.api.delete(`/quizzes/${quizId}`);
  });

  test('EMP-15 video end opens the quiz; passing it starts the next lesson on its own', async ({ page }) => {
    const quizzes: { id: string; sectionId: number; title: string; questions: { options: { text: string; correct: boolean }[] }[] }[] =
      await (await admin.api.get('/quizzes', { params: { courseSlug: AI } })).json();
    const quiz1 = quizzes.find((q) => q.sectionId === 1)!;

    await login(page, email);
    await page.goto(`/dashboard/employee/courses/${AI}`);
    await expect(page.getByText('Section 1 of', { exact: false })).toBeVisible();

    // The quiz stays locked until the video is watched.
    await expect(page.getByText('Finish the video to unlock this lesson')).toBeVisible();
    await watchToEnd(page);

    // Video ended → the quiz appears and is scrolled into view.
    const quizHeading = page.getByRole('heading', { name: quiz1.title });
    await expect(quizHeading).toBeInViewport({ timeout: 20_000 });

    // Pass it → "Up next" counts down, then lesson 2 opens and plays by itself.
    for (const q of quiz1.questions) {
      for (const o of q.options.filter((x) => x.correct)) await page.getByRole('button', { name: o.text, exact: true }).click();
    }
    await page.getByRole('button', { name: 'Submit answers' }).click();
    await expect(page.getByText('Passed!')).toBeVisible();
    await expect(page.getByText(/Up next · starting in \ds/)).toBeVisible();
    await expect(page.getByText('Section 2 of', { exact: false })).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => isPlaying(page), { timeout: 20_000 }).toBe(true);

    // Lesson 2: video end → its quiz; pass → "Play now" skips the countdown into lesson 3.
    await expect.poll(() => page.locator('main video').evaluate((v: HTMLVideoElement) => v.ended), { timeout: 45_000 }).toBe(true);
    await expect(page.getByRole('heading', { name: 'E2E Lesson 2 Check' })).toBeInViewport({ timeout: 20_000 });
    await page.getByRole('button', { name: 'The right answer', exact: true }).click();
    await page.getByRole('button', { name: 'Submit answers' }).click();
    await expect(page.getByText('Passed!')).toBeVisible();
    await page.getByRole('button', { name: 'Play now' }).click();
    await expect(page.getByText('Section 3 of', { exact: false })).toBeVisible();
    await expect.poll(() => isPlaying(page), { timeout: 20_000 }).toBe(true);
  });

  test('EMP-16 a lesson without a quiz moves on at video end, and the countdown can be cancelled', async ({ page }) => {
    // Picks up at lesson 3 (no quiz), which EMP-15 left the employee on.
    await login(page, email);
    await page.goto(`/dashboard/employee/courses/${AI}`);
    await expect(page.getByText('Section 3 of', { exact: false })).toBeVisible();
    await watchToEnd(page);

    await expect(page.getByText(/Up next · starting in \ds/)).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText(/Up next/)).toBeHidden();
    // Still on lesson 3 well after the countdown would have run out.
    await page.waitForTimeout(7_000);
    await expect(page.getByText('Section 3 of', { exact: false })).toBeVisible();
    // Lesson 4 is open in the list, ready when they want it.
    await expect(page.locator('aside ul li button').nth(3)).toBeEnabled();
  });
});
