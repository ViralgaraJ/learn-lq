import { expect, test, type Page } from '@playwright/test';

import { apiLogin, USERS, type Session } from '../support/api';
import { login } from '../support/auth';
import { browserFetch } from '../support/browser';
import { sql } from '../support/stack';

// Sarah has finished every lesson of the Self-Awareness course (seeded), quizzes included.
// Only its last lesson (8) can still be rewatched: the earlier ones closed when she moved on.
const SAF = 'self-awareness-foundation';
const COURSE_URL = `/dashboard/employee/series/${SAF}`;
const sarahLesson8 = `(select vp.id from video_progress vp join users u on u.id = vp.user_id
  join sections s on s.id = vp.section_id join courses c on c.id = s.course_id
  where u.email = '${USERS.sarah}' and c.slug = '${SAF}' and s.position = 8)`;

/** Rewatches of lesson 8 Sarah has used, from the grant the API hands out. */
async function used(page: Page): Promise<number> {
  const r = await browserFetch(page, `/videos/8/playback?courseSlug=${SAF}`);
  return r.status === 200 ? (r.json() as { rewatchesUsed: number }).rewatchesUsed : -1;
}

/**
 * Picks "No limit" (0) or "Limited" (1) with the keyboard: the dropdown closes when the page
 * scrolls, which a pointer pick lower down the Settings page can cause.
 */
async function chooseMode(page: Page, combo: ReturnType<Page['getByRole']>, index: 0 | 1, label: string) {
  await expect(async () => {
    // An instant scroll: a smooth one still moving would close the list as soon as it opens.
    await combo.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await combo.focus();
    if ((await combo.getAttribute('aria-expanded')) !== 'true') await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox')).toBeVisible({ timeout: 2_000 });
    await page.keyboard.press('Home');
    if (index === 1) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(combo).toContainText(label, { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

/** As if the latest rewatch was long ago, so the next visit starts a new one. */
function rewatchOver() {
  sql(`update video_progress set last_rewatch_at = now() - interval '2 days' where id = ${sarahLesson8}`);
}

test.describe('Rewatching finished lessons (admin setting)', () => {
  let admin: Session;
  let before: Record<string, unknown>;

  test.beforeAll(async () => {
    admin = await apiLogin(USERS.admin);
    before = await (await admin.api.get('/settings')).json();
  });

  test.beforeEach(() => {
    sql(`update video_progress set rewatch_count = 0, last_rewatch_at = null where id = ${sarahLesson8}`);
  });

  test.afterAll(async () => {
    await admin.api.put('/settings', { data: before });
  });

  test('EMP-25 a limit of 0: a finished lesson says so and its video is refused', async ({ page }) => {
    await admin.api.put('/settings', { data: { ...before, employeeRewatchLimit: 0 } });

    const playback = page.waitForResponse((r) => /\/videos\/8\/playback/.test(r.url()));
    await login(page, USERS.sarah);
    await page.goto(COURSE_URL);
    expect((await playback).status()).toBe(403);
    await expect(page.getByText('You’ve finished this lesson').or(page.getByText("You've finished this lesson"))).toBeVisible();
    await expect(page.getByText('Rewatching finished lessons is turned off')).toBeVisible();
    await expect(page.locator('main video')).toHaveCount(0);
  });

  test('EMP-26 no limit (the default): a finished lesson plays again straight away', async ({ page }) => {
    await admin.api.put('/settings', { data: { ...before, employeeRewatchLimit: null } });

    const playback = page.waitForResponse((r) => /\/videos\/8\/playback/.test(r.url()));
    await login(page, USERS.sarah);
    await page.goto(COURSE_URL);
    expect((await playback).status()).toBe(200);
    await expect(page.locator('main video')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Watch again' })).toHaveCount(0);
  });

  test('EMP-27 a limit of 2: each "Watch again" uses one, a reload doesn\'t, and then it closes', async ({ page }) => {
    await admin.api.put('/settings', { data: { ...before, employeeRewatchLimit: 2 } });
    await login(page, USERS.sarah);

    // Opening the page uses nothing: it asks first.
    await page.goto(COURSE_URL);
    await expect(page.getByText('You can watch it again 2 more times (2 allowed)')).toBeVisible();
    await expect(page.locator('main video')).toHaveCount(0);
    expect(await used(page)).toBe(0);

    await page.getByRole('button', { name: 'Watch again' }).click();
    await expect(page.locator('main video')).toBeVisible();
    await expect(page.getByText('Rewatch 1 of 2')).toBeVisible();

    // A reload part-way through carries on with the same rewatch.
    await page.reload();
    await expect(page.locator('main video')).toBeVisible();
    await expect(page.getByText('Rewatch 1 of 2')).toBeVisible();
    expect(await used(page)).toBe(1);

    rewatchOver();
    await page.goto(COURSE_URL);
    await expect(page.getByText('You can watch it again 1 more time (2 allowed)')).toBeVisible();
    await page.getByRole('button', { name: 'Watch again' }).click();
    await expect(page.getByText('Rewatch 2 of 2')).toBeVisible();

    rewatchOver();
    await page.goto(COURSE_URL);
    await expect(page.getByText('You\'ve used all 2 rewatches of this lesson')).toBeVisible();
    await expect(page.locator('main video')).toHaveCount(0);
    expect((await browserFetch(page, `/videos/8/rewatch?courseSlug=${SAF}`, { method: 'POST' })).status).toBe(403);
  });

  test('EMP-29 a lesson closes once the next one is started, whatever the limit', async ({ page }) => {
    await admin.api.put('/settings', { data: { ...before, employeeRewatchLimit: null } });
    await login(page, USERS.sarah);
    await page.goto(COURSE_URL);
    const r = await browserFetch(page, `/videos/1/playback?courseSlug=${SAF}`);
    expect(r.status).toBe(403);
    expect(r.text).toContain('moved on to the next lesson');
    expect((await browserFetch(page, `/videos/1/rewatch?courseSlug=${SAF}`, { method: 'POST' })).status).toBe(403);
  });

  test('EMP-28 the admin sets and clears the employee rewatch limit in Settings', async ({ page }) => {
    await admin.api.put('/settings', { data: { ...before, employeeRewatchLimit: null } });
    await login(page, USERS.admin);
    await page.goto('/dashboard/admin/settings');

    const mode = page.getByRole('combobox', { name: 'Employees rewatching finished lessons: limit' });
    await expect(mode).toHaveText(/No limit/);
    await chooseMode(page, mode, 1, 'Limited');
    const count = page.getByLabel('Employees rewatching finished lessons: times allowed');
    await count.fill('3');
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Settings saved.')).toBeVisible();
    expect((await (await admin.api.get('/settings')).json()).employeeRewatchLimit).toBe(3);

    // Saved values come back after a reload.
    await page.reload();
    await expect(count).toHaveValue('3');

    await chooseMode(page, mode, 0, 'No limit');
    await expect(count).toHaveCount(0);
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Settings saved.')).toBeVisible();
    expect((await (await admin.api.get('/settings')).json()).employeeRewatchLimit ?? null).toBeNull();
  });
});
