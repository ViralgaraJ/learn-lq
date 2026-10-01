import { expect, test, type Page } from '@playwright/test';

import { anonymous, apiLogin, PASSWORD, USERS, type Session } from '../support/api';
import { login, loginError, submitLogin } from '../support/auth';
import { createEmployee, otherBrowser, withDevicePolicy, type NewEmployee } from '../support/staff';
import { latestLink, sql, tokenOf } from '../support/stack';

/**
 * Password management (PWD-001 … PWD-012) and Profile & Account (ACCT-001 … ACCT-014)
 * from qa-report/full_e2e_manual_test_cases.csv.
 */

let admin: Session;
let hr: Session;

test.beforeAll(async () => {
  admin = await apiLogin(USERS.admin);
  hr = await apiLogin(USERS.hrAcme, 'e2e-api-hr-account');
});

const status = async (id: string) => (await (await hr.api.get(`/employees/${id}`)).json()).status as string;

/** Emails the outbox holds for an address (subjects). */
async function outboxSubjects(email: string): Promise<string[]> {
  const page = await (await admin.api.get('/email-settings/outbox', { params: { q: email, size: 50 } })).json();
  return (page.items ?? []).filter((i: { recipient: string }) => i.recipient === email).map((i: { subject: string }) => i.subject);
}

async function fillNewPassword(page: Page, password: string, confirm = password) {
  const fields = page.locator('input[type=password]');
  await fields.nth(0).fill(password);
  await fields.nth(1).fill(confirm);
  await page.locator('button[type=submit]').click();
}

async function signOutViaMenu(page: Page) {
  await page.getByRole('button', { name: 'Open user menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
}

// ─── Invites ─────────────────────────────────────────────────────────────────

test.describe('Invites', () => {
  test('PWD-001 an invited employee sets a password and is signed in', async ({ page }) => {
    const invitee = await createEmployee(hr, 'invite01', false);
    const link = new URL(latestLink(invitee.email, 'accept-invite'));
    await page.goto(link.pathname + link.search);
    await fillNewPassword(page, 'QaPass#2026');
    await expect(page).toHaveURL(/\/dashboard\/employee\//, { timeout: 30_000 });
    expect(await status(invitee.id)).toBe('ACTIVE');
  });

  test('PWD-002 the invite form refuses a password under 8 characters', async ({ page }) => {
    const invitee = await createEmployee(hr, 'invite02', false);
    const link = new URL(latestLink(invitee.email, 'accept-invite'));
    await page.goto(link.pathname + link.search);
    await fillNewPassword(page, 'Abc123');
    await expect(page.getByText('Password must be at least 8 characters.')).toBeVisible();
    expect(await status(invitee.id)).toBe('PENDING');
  });

  test('PWD-003 the invite form refuses mismatched passwords', async ({ page }) => {
    const invitee = await createEmployee(hr, 'invite03', false);
    const link = new URL(latestLink(invitee.email, 'accept-invite'));
    await page.goto(link.pathname + link.search);
    await fillNewPassword(page, 'QaPass#2026', 'QaPass#2027');
    await expect(page.getByText('Passwords do not match.')).toBeVisible();
    expect(await status(invitee.id)).toBe('PENDING');
  });

  test('PWD-004 an invite link works only once', async ({ page }) => {
    const invitee = await createEmployee(hr, 'invite04', false);
    const link = new URL(latestLink(invitee.email, 'accept-invite'));
    await page.goto(link.pathname + link.search);
    await fillNewPassword(page, 'QaPass#2026');
    await expect(page).toHaveURL(/\/dashboard\/employee\//, { timeout: 30_000 });
    await signOutViaMenu(page);
    await page.goto(link.pathname + link.search);
    await fillNewPassword(page, 'Another#2026');
    await expect(page.getByText('This invite link is invalid or has expired. Ask your administrator to resend it.')).toBeVisible();
    await submitLogin(page, invitee.email, 'QaPass#2026');
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
  });

  test('PWD-005 the invite page without a token says the link is incomplete', async ({ page }) => {
    const posts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /invite\/accept/.test(r.url())) posts.push(r.url()); });
    await page.goto('/auth/accept-invite');
    await fillNewPassword(page, 'QaPass#2026');
    await expect(page.getByText('This invite link is invalid or incomplete.')).toBeVisible();
    expect(posts).toEqual([]);
  });

  test('PWD-006 an expired invite link is refused', async ({ page }) => {
    const invitee = await createEmployee(hr, 'invite06', false);
    const link = new URL(latestLink(invitee.email, 'accept-invite'));
    // Same as waiting out the invite lifetime.
    sql(`update auth_tokens set expires_at = now() - interval '1 minute' where user_id = '${invitee.id}' and purpose = 'INVITE'`);
    await page.goto(link.pathname + link.search);
    await fillNewPassword(page, 'QaPass#2026');
    await expect(page.getByText(/This invite link is invalid or has expired/)).toBeVisible();
    expect(await status(invitee.id)).toBe('PENDING');
  });
});

// ─── Password reset ──────────────────────────────────────────────────────────

test.describe('Password reset', () => {
  let resetUser: NewEmployee;

  test.beforeAll(async () => {
    resetUser = await createEmployee(hr, 'reset01');
  });

  async function requestReset(page: Page, email: string) {
    await page.goto('/auth/login');
    await page.getByRole('link', { name: 'Forgot?' }).click();
    await expect(page).toHaveURL(/\/auth\/forgot-password/);
    await page.locator('input[type=email]').fill(email);
    await page.locator('button[type=submit]').click();
  }

  test('PWD-007 a reset request shows a neutral confirmation and queues the email', async ({ page }) => {
    await requestReset(page, resetUser.email);
    await expect(page.getByText(`If an account exists for ${resetUser.email}, a password-reset link is on its way.`)).toBeVisible();
    await expect.poll(() => outboxSubjects(resetUser.email)).toContain('Reset your LearnIQ password');
  });

  test('PWD-008 an unknown email gets the same confirmation and no email', async ({ page }) => {
    const unknown = 'nobody.qa@acme.com';
    await requestReset(page, unknown);
    await expect(page.getByText(`If an account exists for ${unknown}, a password-reset link is on its way.`)).toBeVisible();
    expect(await outboxSubjects(unknown)).toEqual([]);
  });

  test('PWD-009 a reset link sets a new password and ends old sessions', async ({ page }) => {
    const anon = await anonymous();
    // Browser B: the same user signed in elsewhere.
    const signedIn = await anon.post('/auth/login', { data: { email: resetUser.email, password: resetUser.password, deviceId: 'e2e-pwd009-b' } });
    const b = { token: (await signedIn.json()).accessToken as string };
    await anon.post('/auth/password/reset-request', { data: { email: resetUser.email } });
    const link = new URL(latestLink(resetUser.email, 'reset-password'));
    await page.goto(link.pathname + link.search);
    await fillNewPassword(page, 'NewQa#2026');
    await expect(page.getByText('Your password has been reset. You can now sign in with your new password.')).toBeVisible();

    await submitLogin(page, resetUser.email, resetUser.password);
    await expect(loginError(page)).toBeVisible();
    await submitLogin(page, resetUser.email, 'NewQa#2026');
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
    // The other device's token no longer works.
    const me = await anon.get('/sessions/me', { headers: { Authorization: `Bearer ${b.token}` } });
    expect(me.status()).toBe(401);
    expect(me.headers()['x-session-revoked']).toBe('PASSWORD_CHANGED');
    resetUser.password = 'NewQa#2026';
  });

  test('PWD-010 the reset form checks length and matching', async ({ page }) => {
    const anon = await anonymous();
    await anon.post('/auth/password/reset-request', { data: { email: resetUser.email } });
    const link = new URL(latestLink(resetUser.email, 'reset-password'));
    await page.goto(link.pathname + link.search);
    await fillNewPassword(page, 'short1');
    await expect(page.getByText('Password must be at least 8 characters.')).toBeVisible();
    await fillNewPassword(page, 'NewQa#2026', 'NewQa#2025');
    await expect(page.getByText('Passwords do not match.')).toBeVisible();
    const res = await anon.post('/auth/login', { data: { email: resetUser.email, password: resetUser.password, deviceId: 'e2e-pwd010' } });
    expect(res.ok(), 'password unchanged').toBeTruthy();
  });

  test('PWD-011 a used or expired reset link is refused', async ({ page }) => {
    const anon = await anonymous();
    await anon.post('/auth/password/reset-request', { data: { email: resetUser.email } });
    const used = new URL(latestLink(resetUser.email, 'reset-password'));
    await page.goto(used.pathname + used.search);
    await fillNewPassword(page, 'Used#2026x');
    await expect(page.getByText(/Your password has been reset/)).toBeVisible();
    resetUser.password = 'Used#2026x';

    await page.goto(used.pathname + used.search);
    await fillNewPassword(page, 'Other#2026');
    await expect(page.getByText('This reset link is invalid or has expired. Request a new one.')).toBeVisible();

    await anon.post('/auth/password/reset-request', { data: { email: resetUser.email } });
    const expired = new URL(latestLink(resetUser.email, 'reset-password'));
    sql(`update auth_tokens set expires_at = now() - interval '1 minute' where user_id = '${resetUser.id}' and purpose = 'PASSWORD_RESET' and used_at is null`);
    await page.goto(expired.pathname + expired.search);
    await fillNewPassword(page, 'Other#2026');
    await expect(page.getByText('This reset link is invalid or has expired. Request a new one.')).toBeVisible();
  });

  test('PWD-012 a reset activates an invited account that never accepted its invite', async ({ page }) => {
    const pending = await createEmployee(hr, 'pending02', false);
    const anon = await anonymous();
    await anon.post('/auth/password/reset-request', { data: { email: pending.email } });
    const link = new URL(latestLink(pending.email, 'reset-password'));
    await page.goto(link.pathname + link.search);
    await fillNewPassword(page, 'QaPass#2026');
    await expect(page.getByText(/Your password has been reset/)).toBeVisible();
    await submitLogin(page, pending.email, 'QaPass#2026');
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
    expect(await status(pending.id)).toBe('ACTIVE');
  });
});

// ─── Profile & account ───────────────────────────────────────────────────────

const PROFILE: Record<string, string> = {
  [USERS.sarah]: '/dashboard/employee/profile',
  [USERS.hrAcme]: '/dashboard/hr/profile',
  [USERS.admin]: '/dashboard/admin/profile',
};
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/**
 * The input under a form label. The profile forms' labels aren't tied to their inputs
 * (no htmlFor/id), so getByLabel can't find them; go through the label's field instead.
 */
const field = (page: Page, label: string) =>
  page.locator('label', { hasText: new RegExp(`^${label}$`) }).locator('xpath=..').locator('input');

async function changePassword(page: Page, current: string, next: string, confirm = next) {
  await field(page, 'Current password').first().fill(current);
  await field(page, 'New password').fill(next);
  await field(page, 'Confirm new password').fill(confirm);
  await page.getByRole('button', { name: 'Change password' }).click();
}

async function loginAs(page: Page, user: NewEmployee) {
  await submitLogin(page, user.email, user.password);
  await expect(page).toHaveURL(/\/dashboard\/employee\//);
}

test.describe('Profile & account', () => {
  test('ACCT-001 My Profile has photo, password, email and devices for every role', async ({ browser }) => {
    for (const email of [USERS.sarah, USERS.hrAcme, USERS.admin]) {
      const ctx = await otherBrowser(browser);
      const page = await ctx.newPage();
      await login(page, email);
      await page.getByTitle('View profile').first().click();
      await expect(page, email).toHaveURL(new RegExp(PROFILE[email]));
      await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
      for (const h of ['Profile Photo', 'Password', 'Email address', 'Your devices']) {
        await expect(page.getByRole('heading', { name: h, exact: true }), `${email}: ${h}`).toBeVisible();
      }
      await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
      await ctx.close();
    }
  });

  test('ACCT-002 changing the password signs the user out to use the new one', async ({ page }) => {
    const user = await createEmployee(hr, 'pwchange01');
    await loginAs(page, user);
    await page.goto('/dashboard/employee/profile');
    await changePassword(page, user.password, 'QaPass#2027');
    await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/, { timeout: 15_000 });
    await submitLogin(page, user.email, user.password);
    await expect(loginError(page)).toBeVisible();
    await submitLogin(page, user.email, 'QaPass#2027');
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
  });

  test('ACCT-003 a wrong current password is refused and nothing changes', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/profile');
    await changePassword(page, 'WrongPass1', 'QaPass#2027');
    await expect(page.getByText('Current password is incorrect.')).toBeVisible();
    await expect(page).toHaveURL(/\/profile/);
    const anon = await anonymous();
    expect((await anon.post('/auth/login', { data: { email: USERS.sarah, password: PASSWORD, deviceId: 'e2e-acct003' } })).ok()).toBeTruthy();
  });

  test('ACCT-004 the new password must be 8+ characters and match', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/profile');
    const sent: string[] = [];
    page.on('request', (r) => { if (/me\/password/.test(r.url())) sent.push(r.url()); });
    await changePassword(page, PASSWORD, 'abc12');
    await expect(page.getByText('New password must be at least 8 characters.')).toBeVisible();
    await changePassword(page, PASSWORD, 'QaPass#2027', 'QaPass#2028');
    await expect(page.getByText('New passwords do not match.')).toBeVisible();
    expect(sent).toEqual([]);
  });

  test('ACCT-005 the show/hide toggle reveals and masks the password', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/profile');
    const input = field(page, 'Current password').first();
    await input.fill('secret-text');
    await page.getByRole('button', { name: 'Show password' }).first().click();
    await expect(input).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).first().click();
    await expect(input).toHaveAttribute('type', 'password');
    await expect(input).toHaveValue('secret-text');
  });

  test('ACCT-006 a password change signs out the other devices', async ({ page, browser }) => {
    const restore = await withDevicePolicy(admin, { employeeMaxDevices: 2, limitMode: 'SIGN_OUT_OLDEST' });
    try {
      const user = await createEmployee(hr, 'pwchange02');
      const b = await otherBrowser(browser);
      const pageB = await b.newPage();
      await loginAs(pageB, user);
      await loginAs(page, user);
      await page.goto('/dashboard/employee/profile');
      await changePassword(page, user.password, 'QaPass#2028');
      await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible();
      await pageB.goto('/dashboard/employee/progress').catch(() => undefined);
      await expect(pageB).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
      await expect(pageB.getByText('Your password was changed. Sign in with your new password.')).toBeVisible();
      await b.close();
    } finally {
      await restore();
    }
  });

  test.describe('Email change', () => {
    let user: NewEmployee;
    const newEmail = () => user.email.replace('@', '.new@');

    test.beforeAll(async () => {
      user = await createEmployee(hr, 'email01');
    });

    test('ACCT-007 an email change waits for confirmation from the new address', async ({ page }) => {
      await loginAs(page, user);
      await page.goto('/dashboard/employee/profile');
      await field(page, 'New email address').fill(newEmail());
      await field(page, 'Current password').last().fill(user.password);
      await page.getByRole('button', { name: 'Send confirmation link' }).click();
      await expect(page.getByText(`Waiting on confirmation for ${newEmail()}.`)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
      await expect.poll(() => outboxSubjects(newEmail())).toContain('Confirm your new LearnIQ email');
      const anon = await anonymous();
      expect((await anon.post('/auth/login', { data: { email: user.email, password: user.password, deviceId: 'e2e-acct007' } })).ok()).toBeTruthy();
    });

    test('ACCT-008 confirming the change switches the sign-in email and signs out every device', async ({ page }) => {
      const anon = await anonymous();
      const old = await anon.post('/auth/login', { data: { email: user.email, password: user.password, deviceId: 'e2e-acct008-old' } });
      const oldToken = (await old.json()).accessToken as string;
      const link = new URL(latestLink(newEmail(), 'confirm-email-change'));
      await page.goto(link.pathname + link.search);
      await expect(page.getByText('Your email has been updated. Sign in with your new address.')).toBeVisible();
      expect((await anon.get('/sessions/me', { headers: { Authorization: `Bearer ${oldToken}` } })).status()).toBe(401);
      await submitLogin(page, user.email, user.password);
      await expect(loginError(page)).toBeVisible();
      await submitLogin(page, newEmail(), user.password);
      await expect(page).toHaveURL(/\/dashboard\/employee\//);
    });
  });

  test('ACCT-009 an email change refuses the same address, one in use, and a wrong password', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/profile');
    const submit = async (email: string, password: string) => {
      await field(page, 'New email address').fill(email);
      await field(page, 'Current password').last().fill(password);
      await page.getByRole('button', { name: 'Send confirmation link' }).click();
    };
    await submit(USERS.sarah, PASSWORD);
    await expect(page.getByRole('alert').filter({ hasText: /already your email address/i })).toBeVisible();
    await submit(USERS.priya, PASSWORD);
    await expect(page.getByRole('alert').filter({ hasText: /An account with this email already exists/ })).toBeVisible();
    await submit('qa.x@example.com', 'WrongPass1');
    await expect(page.getByRole('alert').filter({ hasText: 'Current password is incorrect.' })).toBeVisible();
    await expect(page.getByText(/Waiting on confirmation for/)).toHaveCount(0);
  });

  test('ACCT-010 a cancelled email change cannot be confirmed later', async ({ page }) => {
    const user = await createEmployee(hr, 'email02');
    const target = user.email.replace('@', '.new@');
    await loginAs(page, user);
    await page.goto('/dashboard/employee/profile');
    await field(page, 'New email address').fill(target);
    await field(page, 'Current password').last().fill(user.password);
    await page.getByRole('button', { name: 'Send confirmation link' }).click();
    await expect(page.getByText(`Waiting on confirmation for ${target}.`)).toBeVisible();
    const link = new URL(latestLink(target, 'confirm-email-change'));
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText(/Waiting on confirmation for/)).toHaveCount(0);
    await page.goto(link.pathname + link.search);
    await expect(page.getByText(/This confirmation link is invalid or has expired/)).toBeVisible();
    const anon = await anonymous();
    expect((await anon.post('/auth/login', { data: { email: user.email, password: user.password, deviceId: 'e2e-acct010' } })).ok()).toBeTruthy();
  });

  test('ACCT-011 a profile photo shows in the profile, top bar, side menu and to HR', async ({ page, browser }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/profile');
    await page.locator('input[type=file]').setInputFiles({ name: 'profile.png', mimeType: 'image/png', buffer: PNG_1PX });
    await expect(page.getByText('Save to use this photo.')).toBeVisible();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await page.reload();
    const photos = page.locator('img[src*="profile-photos"]');
    await expect.poll(() => photos.count(), { message: 'photo in profile, top bar and side menu' }).toBeGreaterThanOrEqual(3);

    const ctx = await otherBrowser(browser);
    const hrPage = await ctx.newPage();
    await login(hrPage, USERS.hrAcme);
    await hrPage.goto('/dashboard/hr/employees');
    await expect(hrPage.getByText('Sarah Johnson').first()).toBeVisible();
    const sarahId = (await (await hr.api.get('/employees')).json()).find((e: { email: string }) => e.email === USERS.sarah).id;
    await expect(hrPage.locator(`img[src*="profile-photos/${sarahId}"]`), 'HR roster shows Sarah’s photo').toBeVisible();
    await ctx.close();
  });

  test('ACCT-012 the uploader refuses other file types and files over 10 MB', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/profile');
    const input = page.locator('input[type=file]');
    for (const f of [{ name: 'animation.gif', mimeType: 'image/gif' }, { name: 'document.pdf', mimeType: 'application/pdf' }]) {
      await input.setInputFiles({ ...f, buffer: Buffer.from('x') });
      await expect(page.getByText('Please choose a PNG, JPEG, or WebP image.')).toBeVisible();
    }
    await input.setInputFiles({ name: 'huge.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(12 * 1024 * 1024) });
    await expect(page.getByText('Image must be 10MB or smaller.')).toBeVisible();
    await expect(page.getByText('Save to use this photo.')).toHaveCount(0);
  });

  test('ACCT-013 removing the photo falls back to initials', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/profile');
    const photos = page.locator('img[src*="profile-photos"]');
    if (await photos.count() === 0) {
      await page.locator('input[type=file]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG_1PX });
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    }
    await page.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await page.reload();
    await expect(photos).toHaveCount(0);
    await expect(page.getByText('SJ').first()).toBeVisible();
  });

  test('ACCT-014 a user sees their devices and signs other devices out', async ({ page, browser }) => {
    const restore = await withDevicePolicy(admin, { hrMaxDevices: 3 });
    try {
      const users: { id: string; email: string }[] = await (await admin.api.get('/users')).json();
      await admin.api.delete(`/sessions/users/${users.find((u) => u.email === USERS.hrAcme)!.id}`);
      const [b, c] = [await otherBrowser(browser), await otherBrowser(browser)];
      const [pageB, pageC] = [await b.newPage(), await c.newPage()];
      await login(pageB, USERS.hrAcme);
      await login(pageC, USERS.hrAcme);
      await login(page, USERS.hrAcme);
      await page.goto('/dashboard/hr/profile');
      await expect(page.getByRole('heading', { name: 'Your devices' })).toBeVisible();
      const list = page.locator('main');
      await expect(list.getByText('This device')).toBeVisible();
      await expect(list.getByText('Active now').first()).toBeVisible();
      await expect(list.getByText(/Chrome on Windows/).first()).toBeVisible();
      // Each row has its own Sign out; the other devices are the rows without 'This device'.
      const others = list.locator('li').filter({ hasNot: page.getByText('This device') })
        .getByRole('button', { name: 'Sign out', exact: true });
      await expect(others).toHaveCount(2);

      await others.first().click();
      await expect(others).toHaveCount(1);
      await list.getByRole('button', { name: /Sign out other devices/ }).click();
      await expect(others).toHaveCount(0);

      for (const p of [pageB, pageC]) {
        await p.goto('/dashboard/hr/employees').catch(() => undefined);
        await expect(p).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
        await expect(p.getByText('This device was signed out from another device.')).toBeVisible();
      }
      await page.goto('/dashboard/hr');
      await expect(page).toHaveURL(/\/dashboard\/hr$/);
      await Promise.all([b.close(), c.close()]);
    } finally {
      await restore();
    }
  });
});
