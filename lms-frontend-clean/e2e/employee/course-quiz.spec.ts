import { expect, test, type Page } from '@playwright/test';

import { apiLogin, USERS, type Quiz, type Session } from '../support/api';
import { login } from '../support/auth';

const AI = 'ai-business-grooming';

async function openCourse(page: Page, slug: string) {
  await page.goto(`/dashboard/employee/series/${slug}`);
  // The lesson list renders once the employee's progress has loaded.
  await expect(page.getByRole('heading', { name: 'Lessons', exact: true })).toBeVisible();
}

test.describe('Series and lessons', () => {
  test('EMP-10 My Series lists the company\'s series and search narrows them', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/series');
    const cards = page.locator('main a[href^="/dashboard/employee/series/"]');
    await expect(cards).toHaveCount(7);
    await page.getByLabel('Search series').fill('leadership');
    await expect(cards).toHaveCount(1);
    await cards.first().click();
    await expect(page).toHaveURL(/leadership-management$/);
  });

  test('EMP-11 the series page matches the employee’s real progress', async ({ page }) => {
    const admin = await apiLogin(USERS.admin);
    const users = await (await admin.api.get('/users')).json();
    const sarahId = users.find((u: { email: string }) => u.email === USERS.sarah).id;
    const progress = await (await admin.api.get(`/progress/${sarahId}/leadership-management`)).json();
    const watched = Object.values(progress.videoCompleted).filter(Boolean).length;

    await login(page, USERS.sarah);
    await openCourse(page, 'leadership-management');
    const rows = page.locator('aside ul li button');
    await expect(rows).toHaveCount(10);
    await expect(rows.filter({ hasText: 'Done' })).toHaveCount(watched);
    await expect(page.getByText(`${watched} / 10`)).toBeVisible();
    // Lessons after the current one are locked and can't be opened.
    expect(await page.locator('aside ul li button[disabled]').count()).toBeGreaterThan(0);
  });

  test('EMP-12 a finished lesson can be reopened to rewatch', async ({ page }) => {
    await login(page, USERS.sarah);
    await openCourse(page, 'self-awareness-foundation');
    await page.locator('aside ul li button').first().click();
    await expect(page.getByText('Lesson 1 of 8')).toBeVisible();
    await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  });
});

test.describe('Lesson quiz', () => {
  let admin: Session;
  let quiz: Quiz;

  test.beforeAll(async () => {
    admin = await apiLogin(USERS.admin);
    const quizzes: Quiz[] = await (await admin.api.get('/quizzes', { params: { courseSlug: AI } })).json();
    quiz = quizzes.find((q) => q.sectionId === 1)!;
    // Mike hasn't started the AI course. An admin records lesson 1's video as watched
    // (the demo data has no uploaded videos to play), so its quiz opens.
    const users = await (await admin.api.get('/users')).json();
    const mike = users.find((u: { email: string }) => u.email === USERS.mike);
    const res = await admin.api.post(`/progress/${mike.id}/${AI}/video`, { data: { sectionId: 1 } });
    expect(res.ok(), await res.text()).toBe(true);
  });

  test('EMP-14 quiz choices tell screen readers whether they are selected', async ({ page }) => {
    await login(page, USERS.mike);
    await openCourse(page, AI);
    await expect(page.getByRole('heading', { name: quiz.title })).toBeVisible();
    const option = page.locator('main ol li button').first();
    await option.click();
    const state = await option.evaluate((el) => el.getAttribute('aria-pressed') ?? el.getAttribute('aria-checked'));
    expect(state, 'selected option exposes aria-pressed/aria-checked').toBe('true');
  });
  test('EMP-13 failing shows the score and a retry; passing unlocks the next lesson', async ({ page }) => {
    await login(page, USERS.mike);
    await openCourse(page, AI);
    await expect(page.getByRole('heading', { name: quiz.title })).toBeVisible();

    const submit = page.getByRole('button', { name: 'Submit answers' });
    await expect(submit).toBeDisabled();

    // Wrong answers.
    for (const q of quiz.questions) {
      await page.getByRole('button', { name: q.options.find((o) => !o.correct)!.text, exact: true }).click();
    }
    await submit.click();
    await expect(page.getByText('Not quite')).toBeVisible();
    await expect(page.getByText(/You scored 0% — pass mark is/)).toBeVisible();

    // Right answers.
    await page.getByRole('button', { name: 'Retry quiz' }).click();
    for (const q of quiz.questions) {
      for (const o of q.options.filter((x) => x.correct)) {
        await page.getByRole('button', { name: o.text, exact: true }).click();
      }
    }
    await submit.click();
    await expect(page.getByText('Passed!')).toBeVisible();
    await expect(page.getByText(/You scored 100%/)).toBeVisible();

    // Lesson 1 is done in the lesson list.
    await expect(page.locator('aside ul li button').first()).toContainText('Done');
  });
});
