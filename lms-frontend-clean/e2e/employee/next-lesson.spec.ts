import { expect, test, type Page } from '@playwright/test';

import { apiLogin, USERS, type Session } from '../support/api';
import { submitLogin } from '../support/auth';
import { createEmployee, type NewEmployee } from '../support/staff';

/**
 * Signing in lands on the learner's next lesson: the course (lowest phase first) that has a
 * lesson open and not yet done, with that lesson selected.
 *
 * Plays a seeded 20-second sample clip, so it needs Google Chrome (E2E_CHROMIUM).
 */

interface CourseSummary { slug: string; phase: number; sections: { id: number; title: string }[] }

const video = (page: Page) => page.locator('main video');

async function signIn(page: Page, emp: NewEmployee) {
  await submitLogin(page, emp.email, emp.password);
  await expect(page).toHaveURL(/\/dashboard\/employee\/courses\/[^/]+$/);
}

test.describe('Continue with the next lesson', () => {
  test.describe.configure({ timeout: 150_000 });

  let hr: Session;
  let admin: Session;

  test.beforeAll(async () => {
    hr = await apiLogin(USERS.hrAcme);
    admin = await apiLogin(USERS.admin);
  });

  test('NEXT-01 after finishing a lesson video, signing in again opens what comes next', async ({ page }) => {
    // A new employee with every lesson released.
    const emp = await createEmployee(hr, 'next-lesson');
    const start = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
    expect((await admin.api.put(`/schedules/${emp.id}`, { data: { programStartDate: start } })).ok()).toBe(true);
    // Same company, so HR sees the courses and quizzes the learner gets.
    const courses: CourseSummary[] = await (await hr.api.get('/courses')).json();
    const first = [...courses].sort((a, b) => a.phase - b.phase)[0];
    const quizzes: { sectionId: number }[] = await (await hr.api.get(`/quizzes?courseSlug=${first.slug}`)).json();
    const lesson1HasQuiz = quizzes.some((q) => q.sectionId === first.sections[0].id);

    await signIn(page, emp);
    await expect(page).toHaveURL(new RegExp(`/courses/${first.slug}$`));
    await expect(page.getByText(first.sections[0].title).first()).toBeVisible();

    await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 20_000 }).toBeGreaterThan(0);
    await video(page).evaluate((v: HTMLVideoElement) => { v.muted = true; });
    await video(page).click();
    await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.ended), { timeout: 45_000 }).toBe(true);
    await page.getByRole('button', { name: 'Sign Out' }).first().click();
    await expect(page).toHaveURL(/\/auth\/login/);

    await signIn(page, emp);
    await expect(page).toHaveURL(new RegExp(`/courses/${first.slug}$`));
    if (lesson1HasQuiz) {
      // The video is done but its quiz isn't: that's the next step, so the quiz is open.
      await expect(page.getByText(first.sections[0].title).first()).toBeVisible();
      await expect(page.getByText('Finish the video to unlock this lesson\'s quiz.')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Submit answers' })).toBeVisible();
    } else {
      await expect(page.locator('main').getByText(first.sections[1].title).first()).toBeVisible();
    }
  });
});
