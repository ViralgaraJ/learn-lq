import path from 'node:path';

import { expect, test } from '@playwright/test';

import { apiLogin, USERS } from '../support/api';
import { login } from '../support/auth';
import { browserFetch } from '../support/browser';
import { sql } from '../support/stack';

/**
 * Presenter photos: an admin uploads one on the presenter form; admins, HR and employees
 * see it wherever the presenter appears. Saving without it removes it.
 */

const PHOTO = path.join(__dirname, '../../src/assets/logo-badge.jpg');

interface Presenter { id: string; name: string; photoUrl?: string | null }

test.describe.configure({ mode: 'serial' });

test.describe('Presenter photos', () => {
  let presenter: Presenter;
  let seriesSlug: string;

  test.beforeAll(async () => {
    const admin = await apiLogin(USERS.admin);
    const courses: { slug: string; presenterIds: string[] }[] = await (await admin.api.get('/courses')).json();
    const course = courses.find((c) => c.presenterIds.length > 0)!;
    seriesSlug = course.slug;
    presenter = await (await admin.api.get(`/presenters/${course.presenterIds[0]}`)).json();
    await admin.api.dispose();
  });

  test.afterAll(() => {
    sql(`DELETE FROM presenter_photos WHERE presenter_id = (SELECT id FROM presenters WHERE slug = '${presenter.id}');
         UPDATE presenters SET photo_url = NULL WHERE slug = '${presenter.id}';`);
  });

  test('PRES-01 an admin uploads a photo; it is served at a versioned URL', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto(`/dashboard/admin/presenters/${presenter.id}`);
    await page.getByLabel('Presenter photo').setInputFiles(PHOTO);
    await expect(page.getByText('Saved with the presenter.')).toBeVisible();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/dashboard\/admin\/presenters$/);

    const saved: Presenter = (await browserFetch(page, `/presenters/${presenter.id}`)).json() as Presenter;
    expect(saved.photoUrl).toMatch(new RegExp(`^/presenters/${presenter.id}/photo\\?v=\\d+$`));
    const img = page.getByRole('row').filter({ hasText: presenter.name }).locator('img');
    await expect(img).toHaveAttribute('src', `/api/backend${saved.photoUrl}`);
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  });

  test('PRES-02 HR and employees see it; visitors cannot fetch it', async ({ page, browser }) => {
    const anon = await (await browser.newContext()).request.get(`${process.env.E2E_API_URL ?? 'http://localhost:8081'}/presenters/${presenter.id}/photo`);
    expect(anon.status()).toBe(401);

    await login(page, USERS.hrAcme);
    await page.goto(`/dashboard/hr/series/${seriesSlug}`);
    const hrImg = page.getByText('Presented by').locator('xpath=..').locator('img').first();
    await expect.poll(() => hrImg.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

    const employee = await (await browser.newContext()).newPage();
    await login(employee, USERS.sarah);
    await employee.goto(`/dashboard/employee/presenters/${presenter.id}`);
    const img = employee.locator('main img').first();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    const photo = await browserFetch(employee, `/presenters/${presenter.id}/photo`);
    expect(photo.status).toBe(200);
    expect(photo.headers['content-type']).toBe('image/jpeg');
    await employee.context().close();
  });

  test('PRES-03 removing the photo and saving falls back to initials', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto(`/dashboard/admin/presenters/${presenter.id}`);
    await page.getByRole('button', { name: 'Remove photo' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/dashboard\/admin\/presenters$/);
    const after: Presenter = (await browserFetch(page, `/presenters/${presenter.id}`)).json() as Presenter;
    expect(after.photoUrl ?? null).toBeNull();
    expect(sql(`SELECT count(*) FROM presenter_photos WHERE presenter_id = (SELECT id FROM presenters WHERE slug = '${presenter.id}');`)).toBe('0');
    expect((await browserFetch(page, `/presenters/${presenter.id}/photo`)).status).toBe(404);
  });
});
