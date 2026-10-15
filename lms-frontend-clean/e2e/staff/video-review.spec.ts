import { expect, test, type Locator, type Page } from '@playwright/test';

import { anonymous, apiLogin, USERS, type Session } from '../support/api';
import { login } from '../support/auth';
import { sql } from '../support/stack';

/**
 * Admin/HR lesson video review: admins may fast-forward, HR may not, and neither counts as
 * training (no lesson watch progress). HR's review viewing is kept apart, only so a lesson
 * they've watched can be closed when HR rewatching is off. Every seeded lesson has a 20s
 * sample clip (VideoSampleSeeder).
 *
 * The clip is H.264, which Playwright's bundled Chromium can't decode: run these with
 * E2E_CHROMIUM pointing at Google Chrome (see e2e/README.md).
 */

interface CourseSummary { slug: string; sections: { id: number; title: string }[] }

/** Plays the open player muted, jumps to `to` seconds and returns where it ends up. */
async function trySkip(video: Locator, to: number): Promise<number> {
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), {
    message: 'video metadata loads (needs a browser with H.264, see E2E_CHROMIUM)',
  }).toBeGreaterThanOrEqual(1);
  await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    await v.play().catch(() => undefined);
  });
  await video.evaluate((v: HTMLVideoElement, t: number) => { v.currentTime = t; }, to);
  await video.page().waitForTimeout(1500);
  return video.evaluate((v: HTMLVideoElement) => v.currentTime);
}

/** Collects lesson progress heartbeats the page sends (not HR's /review/progress). */
function heartbeats(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (r) => { if (/\/videos\/\d+\/progress/.test(r.url())) sent.push(r.url()); });
  return sent;
}

test.describe('Lesson video review (Admin / HR)', () => {
  let admin: Session;
  let hr: Session;
  let course: CourseSummary; // a course HR (Acme) can see

  test.beforeAll(async () => {
    // HR's review viewing is kept, and an earlier run would have HR start past 0 or find a
    // lesson already watched: start them from nothing.
    sql(`delete from review_progress where user_id = (select id from users where email = '${USERS.hrAcme}')`);
    admin = await apiLogin(USERS.admin);
    hr = await apiLogin(USERS.hrAcme);
    const courses: CourseSummary[] = await (await hr.api.get('/courses')).json();
    course = courses.find((c) => c.sections.length > 1)!;
    expect(course, 'HR can see a course with lessons').toBeTruthy();
  });

  test('VID-01 the review API: admins may fast-forward, HR may not, employees and visitors are refused', async () => {
    const lesson = course.sections[1].id; // not the first: review ignores lesson order and release dates
    const params = { courseSlug: course.slug };

    const asAdmin = await admin.api.get(`/videos/${lesson}/review`, { params });
    expect(asAdmin.status()).toBe(200);
    expect((await asAdmin.json()).canSeek).toBe(true);

    const asHr = await hr.api.get(`/videos/${lesson}/review`, { params });
    expect(asHr.status()).toBe(200);
    expect((await asHr.json()).canSeek).toBe(false);

    const employee = await apiLogin(USERS.priya);
    expect((await employee.api.get(`/videos/${lesson}/review`, { params })).status()).toBe(403);
    const anon = await anonymous();
    expect((await anon.get(`/videos/${lesson}/review`, { params })).status()).toBe(401);
  });

  test('VID-02 admin previews a lesson and can fast-forward; nothing is recorded', async ({ page }) => {
    const sent = heartbeats(page);
    await login(page, USERS.admin);
    await page.goto(`/dashboard/admin/courses/${course.slug}`);
    await page.getByRole('button', { name: 'Preview' }).first().click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Fast-forward allowed')).toBeVisible();
    const at = await trySkip(dialog.locator('video'), 15);
    expect(at, 'admin jump to 15s stays there').toBeGreaterThanOrEqual(14);

    await page.waitForTimeout(9000); // longer than one heartbeat interval (8s)
    expect(sent, 'review sends no watch progress').toEqual([]);
  });

  test('VID-03 HR watches a lesson without fast-forward; rewinding works; nothing is recorded', async ({ page }) => {
    const sent = heartbeats(page);
    await login(page, USERS.hrAcme);
    await page.goto(`/dashboard/hr/courses/${course.slug}`);
    await expect(page.getByRole('heading', { name: 'Lesson videos' })).toBeVisible();
    await page.getByRole('button', { name: 'Watch' }).first().click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('No fast-forward')).toBeVisible();
    const video = dialog.locator('video');
    const at = await trySkip(video, 15);
    expect(at, 'HR jump to 15s snaps back').toBeLessThan(5);

    // Watch a little, then go back to the start: allowed.
    await page.waitForTimeout(3000);
    const back = await video.evaluate((v: HTMLVideoElement) => { v.currentTime = 0.5; return v.currentTime; });
    expect(back).toBeLessThan(2);

    await page.waitForTimeout(9000);
    expect(sent, 'review sends no watch progress').toEqual([]);
  });

  test('VID-05 HR rewatch limit: 0 closes a lesson HR has watched to the end, 1 allows one more go; admins are never limited', async () => {
    const lesson = course.sections[course.sections.length - 1].id;
    const params = { courseSlug: course.slug };
    const before = await (await admin.api.get('/settings')).json();
    const hrRow = `(select rp.id from review_progress rp join users u on u.id = rp.user_id
      join sections s on s.id = rp.section_id join courses c on c.id = s.course_id
      where u.email = '${USERS.hrAcme}' and c.slug = '${course.slug}' and s.position = ${lesson})`;
    try {
      await admin.api.put('/settings', { data: { ...before, hrRewatchLimit: 0 } });
      expect((await hr.api.get(`/videos/${lesson}/review`, { params })).status(), 'not watched yet').toBe(200);

      // The 20s clip, watched in real time: the server credits at most ~1.5x the time between beats.
      const beat = (sec: number) => hr.api.post(`/videos/${lesson}/review/progress`, {
        params, data: { positionSec: sec, furthestPositionSec: sec, watchedSec: sec },
      });
      expect((await (await beat(10)).json()).completed).toBe(false);
      await new Promise((r) => setTimeout(r, 8000));
      expect((await (await beat(20)).json()).completed).toBe(true);

      const again = await hr.api.get(`/videos/${lesson}/review`, { params });
      expect(again.status()).toBe(403);
      expect(await again.text()).not.toContain('m3u8');
      expect((await admin.api.get(`/videos/${lesson}/review`, { params })).status(), 'admins always can').toBe(200);

      // One more go: asked first (no stream), then started (stream, one used).
      await admin.api.put('/settings', { data: { ...before, hrRewatchLimit: 1 } });
      const ask = await (await hr.api.get(`/videos/${lesson}/review`, { params })).json();
      expect(ask).toMatchObject({ rewatchConfirmRequired: true, rewatchLimit: 1, rewatchesUsed: 0 });
      expect(ask.manifestUrl, 'no stream until they start it').toBeUndefined();
      const started = await (await hr.api.post(`/videos/${lesson}/review/rewatch`, { params })).json();
      expect(started.manifestUrl).toContain('master.m3u8');
      expect(started.rewatchesUsed).toBe(1);

      sql(`update review_progress set last_rewatch_at = now() - interval '2 days' where id = ${hrRow}`);
      const usedUp = await hr.api.get(`/videos/${lesson}/review`, { params });
      expect(usedUp.status()).toBe(403);
      expect(await usedUp.text()).toContain('used all 1 rewatch');
    } finally {
      await admin.api.put('/settings', { data: before });
    }
  });

  test('VID-04 the employee lesson player still blocks fast-forward', async ({ page }) => {
    // Priya is mid-way through her current lesson; read how far she has already watched.
    const grant = page.waitForResponse((r) => /\/videos\/\d+\/playback/.test(r.url()) && r.ok());
    await login(page, USERS.priya);
    const furthest = Number((await (await grant).json()).furthestPositionSeconds ?? 0);
    test.skip(furthest > 8, `the landing lesson is already watched to ${furthest}s`);

    const video = page.locator('video');
    await expect(video).toBeVisible();
    await expect(page.getByText('No fast-forward')).toBeVisible();
    const at = await trySkip(video, 18);
    expect(at, 'employee jump to 18s snaps back').toBeLessThan(furthest + 5);
  });
});
