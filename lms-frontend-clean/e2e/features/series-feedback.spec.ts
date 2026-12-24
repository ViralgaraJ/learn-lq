import { expect, test } from '@playwright/test';

import { apiLogin, USERS } from '../support/api';
import { login } from '../support/auth';
import { browserFetch } from '../support/browser';
import { sql } from '../support/stack';

/**
 * Series feedback: an employee can rate a series only after finishing every lesson in it,
 * and edit it until an admin replies. Admins see every company's queue and reply; HR can
 * read their own company's feedback but not mark or reply to it.
 */

interface Overview { items: unknown[]; awaiting: { slug: string; title: string }[] }

/** A seeded employee who has finished a series, and that series. */
let employee: string;
let series: { slug: string; title: string };

test.describe.configure({ mode: 'serial' });

test.describe('Series feedback', () => {
  test.beforeAll(async () => {
    sql('DELETE FROM series_feedback;');
    for (const email of [USERS.sarah, USERS.ravindu, USERS.priya, USERS.lisa]) {
      const s = await apiLogin(email);
      const mine: Overview = await (await s.api.get('/feedback/mine')).json();
      await s.api.dispose();
      if (mine.awaiting.length) {
        employee = email;
        series = mine.awaiting[0];
        return;
      }
    }
    throw new Error('No seeded employee has finished a series');
  });

  test.afterAll(() => {
    sql("DELETE FROM series_feedback; DELETE FROM email_outbox WHERE kind = 'feedback reply';");
  });

  test('FB-01 a series that is not finished is locked, in the page and in the API', async ({ page }) => {
    const mike = await apiLogin(USERS.mike);
    const mine: Overview = await (await mike.api.get('/feedback/mine')).json();
    const courses: { slug: string }[] = await (await mike.api.get('/courses')).json();
    const open = courses.find((c) => !mine.awaiting.some((a) => a.slug === c.slug))!;
    const refused = await mike.api.put(`/feedback/series/${open.slug}`, { data: { rating: 5, comment: 'Trying before the end' } });
    expect(refused.status()).toBe(400);
    expect((await refused.json()).message).toContain('Finish every lesson');
    await mike.api.dispose();

    await login(page, USERS.mike);
    await page.goto(`/dashboard/employee/series/${open.slug}`);
    await expect(page.getByRole('heading', { name: 'Series feedback' })).toBeVisible();
    await expect(page.getByText(/Finish all \d+ lessons to share/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send feedback' })).toHaveCount(0);
  });

  test('FB-02 an employee who finished rates the series; the form checks what is required', async ({ page }) => {
    await login(page, employee);
    await page.goto('/dashboard/employee/feedback');
    await expect(page.getByText('Waiting for your feedback')).toBeVisible();
    await page.getByRole('link', { name: new RegExp(series.title) }).first().click();

    const card = page.locator('#series-feedback');
    await expect(card.getByRole('heading', { name: 'How was this series?' })).toBeVisible();
    await card.getByRole('button', { name: 'Send feedback' }).click();
    await expect(card.getByText('Choose an overall rating.')).toBeVisible();
    await expect(card.getByText('Please write at least 10 characters.')).toBeVisible();

    await card.getByRole('radiogroup', { name: 'Overall rating' }).getByRole('radio', { name: /^4 stars/ }).click();
    await card.getByRole('radiogroup', { name: 'Content quality' }).getByRole('radio', { name: /^5 stars/ }).click();
    await card.getByRole('radio', { name: 'Yes' }).click();
    await card.getByRole('textbox').fill('Practical exercises. More workplace examples would help.');
    await card.getByRole('button', { name: 'Send feedback' }).click();

    await expect(card.getByText('Thank you! Your feedback was sent.')).toBeVisible();
    await expect(card.getByText('Practical exercises. More workplace examples would help.')).toBeVisible();
    await expect(card.getByText('Would recommend')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Edit' })).toBeVisible();
  });

  test('FB-03 HR reads only their own company\'s feedback and cannot answer it', async () => {
    const hr = await apiLogin(USERS.hrAcme);
    const list = await hr.api.get('/feedback');
    expect(list.status()).toBe(200);
    const page: { items: { id: string; employee: { email: string; companyName: string } }[] } = await list.json();
    // Every row is an Acme employee; asking for another company changes nothing.
    expect(page.items.every((f) => f.employee.email.endsWith('@acme.com'))).toBe(true);
    const other = await hr.api.get(`/feedback?companyId=${crypto.randomUUID()}`);
    expect((await other.json()).items.length).toBe(page.items.length);
    expect((await hr.api.get('/feedback/summary')).status()).toBe(200);
    if (employee.endsWith('@acme.com')) expect(page.items.length).toBeGreaterThan(0);

    const id = page.items[0]?.id ?? crypto.randomUUID();
    expect((await hr.api.put(`/feedback/${id}/reply`, { data: { message: 'From HR' } })).status()).toBe(403);
    expect((await hr.api.post(`/feedback/${id}/review`)).status()).toBe(403);
    expect((await hr.api.get('/feedback/new-count')).status()).toBe(403);
    expect((await hr.api.get('/feedback/mine')).status()).toBe(403);
    await hr.api.dispose();
  });

  test('FB-04 an admin opens it (marked read) and replies; the employee sees the reply once', async ({ page, browser }) => {
    await login(page, USERS.admin);
    await page.goto('/dashboard/admin/feedback');
    await expect(page.getByRole('tab', { name: /New/ })).toHaveAttribute('aria-selected', 'true');
    const row = page.getByRole('button').filter({ hasText: 'Practical exercises' });
    await row.click();

    const drawer = page.getByRole('dialog');
    await expect(drawer.getByText('Read', { exact: true })).toBeVisible(); // opening marks it read
    await drawer.getByRole('textbox', { name: 'Reply' }).fill('Thank you! More examples are coming next month.');
    await drawer.getByRole('button', { name: 'Send reply' }).click();
    await expect(drawer.getByText(/Reply sent\. .* has been emailed\./)).toBeVisible();
    await expect(drawer.getByText('Not seen yet')).toBeVisible();
    expect(sql("SELECT count(*) FROM email_outbox WHERE kind = 'feedback reply';")).toBe('1');

    const employeePage = await (await browser.newContext()).newPage();
    await login(employeePage, employee);
    await expect(employeePage.locator('aside a[href="/dashboard/employee/feedback"]').first()).toContainText('1');
    await employeePage.goto('/dashboard/employee/feedback');
    await expect(employeePage.getByText('Thank you! More examples are coming next month.')).toBeVisible();
    await expect(employeePage.getByText(/Reply from/)).toBeVisible();
    await expect(employeePage.locator('aside a[href="/dashboard/employee/feedback"]').first()).not.toContainText('1');
    // Replied feedback can't be changed any more.
    await expect(employeePage.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    const edit = await browserFetch(employeePage, `/feedback/series/${series.slug}`, { method: 'PUT', body: { rating: 1, comment: 'Changing it afterwards' } });
    expect(edit.status).toBe(409);
    await employeePage.context().close();

    await page.reload();
    await page.getByRole('tab', { name: /Replied/ }).click();
    await page.getByRole('button').filter({ hasText: 'Practical exercises' }).click();
    await expect(page.getByRole('dialog').getByText(/Seen by/)).toBeVisible();
  });
});
