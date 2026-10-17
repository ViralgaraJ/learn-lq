import { expect, test } from '@playwright/test';

import { anonymous, apiLogin, USERS, type Session } from '../support/api';
import { login } from '../support/auth';
import { sql } from '../support/stack';

/**
 * Support contact: an admin sets the hotline and email in Settings; employees and HR open
 * them from Help & support; the sign-in page shows them when the admin allows it.
 */

const PHONE = '+94 11 234 5678';
const EMAIL = 'support@spaizetrans.example';

test.describe.configure({ mode: 'serial' });

test.describe('Support contact', () => {
  let admin: Session;

  test.beforeAll(async () => {
    sql('UPDATE support_contact SET hotline_phone = NULL, hotline_hours = NULL, support_email = NULL, email_response_time = NULL, note = NULL, show_on_sign_in = true;');
    admin = await apiLogin(USERS.admin);
  });

  test.afterAll(async () => {
    sql('UPDATE support_contact SET hotline_phone = NULL, hotline_hours = NULL, support_email = NULL, email_response_time = NULL, note = NULL, show_on_sign_in = true, updated_by = NULL;');
    await admin.api.dispose();
  });

  test('SUP-01 before anything is set, Help & support says who to ask and the sign-in page shows nothing', async ({ page }) => {
    const anon = await anonymous();
    expect((await anon.get('/auth/support-contact')).status()).toBe(204);

    await login(page, USERS.sarah);
    await page.getByRole('button', { name: /Help & support/i }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Help & support' });
    await expect(dialog).toContainText('Please contact your HR team for help.');
  });

  test('SUP-02 an admin sets the contact in Settings, with checks and a live preview', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto('/dashboard/admin/settings');
    const save = page.getByRole('button', { name: 'Save support contact' });

    await page.getByLabel('Hotline number', { exact: true }).fill('call us');
    await expect(page.getByText('Enter a phone number, e.g. +94 11 234 5678')).toBeVisible();
    await expect(save).toBeDisabled();

    await page.getByLabel('Hotline number', { exact: true }).fill(PHONE);
    await page.getByLabel('Hotline hours', { exact: true }).fill('Mon–Fri, 8:30 AM – 5:30 PM');
    await page.getByLabel('Support email', { exact: true }).fill(EMAIL.toUpperCase());
    await page.getByLabel('Email reply time', { exact: true }).fill('We reply within 1 business day');
    await page.getByLabel('Note', { exact: true }).fill('For sign-in problems call the hotline.');

    const preview = page.getByRole('region', { name: 'Hotline', exact: true });
    await expect(preview).toContainText(PHONE);
    await expect(preview.getByRole('link', { name: 'Call now' })).toHaveAttribute('href', 'tel:+94112345678');

    await save.click();
    await expect(page.getByText('Saved. Employees and HR see it under Help & support.')).toBeVisible();
    await expect(page.getByText(/Last changed by/)).toBeVisible();
    // Stored tidied: the email in lower case.
    expect(sql('SELECT support_email FROM support_contact;')).toBe(EMAIL);
  });

  test('SUP-03 an employee opens it from the sidebar, with call and email ready to go', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.getByRole('button', { name: /Help & support/i }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Help & support' });
    await expect(dialog.getByRole('link', { name: 'Call now' })).toHaveAttribute('href', 'tel:+94112345678');
    await expect(dialog).toContainText('Mon–Fri, 8:30 AM – 5:30 PM');
    await expect(dialog).toContainText('For sign-in problems call the hotline.');

    const href = await dialog.getByRole('link', { name: 'Send email' }).getAttribute('href');
    expect(href).toMatch(new RegExp(`^mailto:${EMAIL}\\?subject=`));
    const body = new URLSearchParams(href!.split('?')[1]).get('body')!;
    expect(body).toContain(`Account email: ${USERS.sarah}`);
    expect(body).toContain('Role: Employee');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('SUP-04 HR opens it from the user menu', async ({ page }) => {
    await login(page, USERS.hrAcme);
    await page.getByRole('button', { name: 'Open user menu' }).click();
    await page.getByRole('menuitem', { name: 'Help & support' }).click();
    await expect(page.getByRole('dialog', { name: 'Help & support' }).getByRole('region', { name: 'Email', exact: true })).toContainText(EMAIL);
  });

  test('SUP-05 the sign-in page shows it only while the admin allows it', async ({ page }) => {
    await page.goto('/auth/login');
    const help = page.getByRole('button', { name: 'Contact support' });
    await help.click();
    const dialog = page.getByRole('dialog', { name: 'Help signing in' });
    await expect(dialog.getByRole('link', { name: 'Call now' })).toHaveAttribute('href', 'tel:+94112345678');
    const mail = await dialog.getByRole('link', { name: 'Send email' }).getAttribute('href');
    expect(new URLSearchParams(mail!.split('?')[1]).get('subject')).toBe('Help signing in');
    await page.keyboard.press('Escape');

    const current = await (await admin.api.get('/support/contact/settings')).json();
    const c = current.contact;
    const off = await admin.api.put('/support/contact', {
      data: { hotlinePhone: c.hotlinePhone, hotlineHours: c.hotlineHours, supportEmail: c.supportEmail,
        emailResponseTime: c.emailResponseTime, note: c.note, showOnSignIn: false },
    });
    expect(off.ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(help).toHaveCount(0);
  });

  test('SUP-06 only admins change it; it is not readable without signing in; bad values are refused', async () => {
    const body = { hotlinePhone: '+94 77 000 0000', supportEmail: 'x@y.com', showOnSignIn: true };
    for (const who of [USERS.hrAcme, USERS.sarah]) {
      const s = await apiLogin(who);
      expect((await s.api.put('/support/contact', { data: body })).status(), who).toBe(403);
      expect((await s.api.get('/support/contact/settings')).status(), who).toBe(403);
      expect((await s.api.get('/support/contact')).status(), who).toBe(200);
      await s.api.dispose();
    }
    const anon = await anonymous();
    expect((await anon.get('/support/contact')).status()).toBe(401);

    const bad = await admin.api.put('/support/contact', { data: { hotlinePhone: '12', showOnSignIn: true } });
    expect(bad.status()).toBe(400);
    expect((await bad.json()).message).toContain('phone number');
  });
});
