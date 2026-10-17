import { expect, test, type Page } from '@playwright/test';

import { anonymous, apiLogin, PASSWORD, USERS, type Session } from '../support/api';
import { acceptDeviceLimit, confirmDeviceSignOut, login, loginError, submitLogin } from '../support/auth';
import { createEmployee, otherBrowser, reopenBrowser, withDevicePolicy } from '../support/staff';
import { sql } from '../support/stack';

/**
 * Authentication cases AUTH-001 … AUTH-035 from qa-report/full_e2e_manual_test_cases.csv.
 * Each test's title starts with the spreadsheet ID; update-qa-csv.mjs copies the result back.
 */

const SHORT = process.env.E2E_SHORT_TOKENS === '1';
const SHORT_REASON = 'needs the short-token run (E2E_SHORT_TOKENS=1 on a backend with E2E_JWT_ACCESS_TTL=60, E2E_JWT_REFRESH_TTL=300)';

const sessionCookie = async (page: Page) =>
  (await page.context().cookies()).find((c) => /next-auth\.session-token/.test(c.name));

async function employeeId(staff: Session, email: string): Promise<string> {
  const list: { id: string; email: string }[] = await (await staff.api.get('/employees')).json();
  return list.find((e) => e.email === email)!.id;
}

/** Active sessions of a user, as an admin sees them. */
async function activeSessions(admin: Session, userId: string): Promise<{ id: string }[]> {
  return (await (await admin.api.get(`/sessions/users/${userId}`)).json()).sessions;
}

/** POST /auth/login straight to the backend, choosing devices to sign out, as a script could. */
async function apiLoginRaw(email: string, evictSessionIds: string[]) {
  const anon = await anonymous();
  return anon.post('/auth/login', {
    data: { email, password: PASSWORD, deviceId: 'e2e-raw', evictSessionIds, confirmDeviceSignOut: true },
  });
}

/** Ends every session of a user, so a device-limit test starts from zero devices. */
async function signOutEverywhere(admin: Session, email: string) {
  const users: { id: string; email: string }[] = await (await admin.api.get('/users')).json();
  const id = users.find((u) => u.email === email)!.id;
  expect((await admin.api.delete(`/sessions/users/${id}`)).ok()).toBeTruthy();
}

let admin: Session;
let hr: Session;

test.beforeAll(async () => {
  admin = await apiLogin(USERS.admin);
  hr = await apiLogin(USERS.hrAcme, 'e2e-api-hr-auth');
});

test.describe('Sign-in', () => {
  test('AUTH-001 an employee signs in and lands on their current series', async ({ page }) => {
    await submitLogin(page, USERS.sarah);
    await acceptDeviceLimit(page); // Sarah is signed in elsewhere: confirm signing that device out
    await expect(page).toHaveURL(/\/dashboard\/employee\/series\/[^/]+$/);
    const nav = page.getByRole('navigation').first();
    for (const item of ['My Series', 'My Progress', 'Notifications']) {
      await expect(nav.getByRole('link', { name: item })).toBeVisible();
    }
  });

  test('AUTH-002 HR signs in and lands on the HR dashboard of their company', async ({ page }) => {
    await submitLogin(page, USERS.hrAcme);
    await expect(page).toHaveURL(/\/dashboard\/hr$/);
    await expect(page.getByRole('heading', { name: /^Good (morning|afternoon|evening), Nadeesha/ })).toBeVisible();
    await expect(page.getByText(/Acme Corp/).first()).toBeVisible();
  });

  test('AUTH-003 an admin signs in and lands on the admin dashboard', async ({ page }) => {
    await submitLogin(page, USERS.admin);
    await expect(page).toHaveURL(/\/dashboard\/admin$/);
    const nav = page.getByRole('navigation').first();
    for (const item of ['Dashboard', 'Companies', 'User Management', 'Departments', 'Series', 'Quizzes',
      'Presenters', 'Analytics', 'Notifications', 'Email Alerts', 'Settings']) {
      // A count badge (e.g. pending access requests) may follow the label.
      await expect(nav.getByRole('link', { name: new RegExp(`^${item}\\s*\\d*$`) })).toBeVisible();
    }
  });

  test('AUTH-004 the email is not case-sensitive', async ({ page }) => {
    await submitLogin(page, USERS.sarah.toUpperCase());
    await acceptDeviceLimit(page); // Sarah is signed in elsewhere: confirm signing that device out
    await expect(page).toHaveURL(/\/dashboard\/employee\/series\//);
  });

  test('AUTH-005 an unregistered email is refused with the generic message', async ({ page }) => {
    await submitLogin(page, 'not.registered.qa@acme.com');
    await expect(loginError(page)).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/);
    expect(await sessionCookie(page)).toBeUndefined();
  });

  test('AUTH-006 a wrong password shows the same message as an unknown email', async ({ page }) => {
    await submitLogin(page, 'not.registered.qa@acme.com');
    const unknown = await loginError(page).textContent();
    await submitLogin(page, USERS.sarah, 'WrongPass123');
    await expect(loginError(page)).toBeVisible();
    expect(await loginError(page).textContent()).toBe(unknown);
  });

  test('AUTH-007 the password is case-sensitive', async ({ page }) => {
    await submitLogin(page, USERS.sarah, PASSWORD.toUpperCase());
    await expect(loginError(page)).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('AUTH-008 Sign In is disabled while the email is empty', async ({ page }) => {
    await page.goto('/auth/login');
    await page.locator('input[type=password]').fill(PASSWORD);
    await expect(page.locator('button[type=submit]')).toBeDisabled();
  });

  test('AUTH-009 Sign In is disabled while the password is empty', async ({ page }) => {
    await page.goto('/auth/login');
    await page.locator('input[type=email]').fill(USERS.sarah);
    await expect(page.locator('button[type=submit]')).toBeDisabled();
  });

  test('AUTH-010 an email without @ is stopped by the field validation', async ({ page }) => {
    const posts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /\/api\/auth\/callback/.test(r.url())) posts.push(r.url()); });
    await submitLogin(page, 'sarah.johnson.acme.com');
    const email = page.locator('input[type=email]');
    expect(await email.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
    expect(await email.evaluate((el: HTMLInputElement) => el.validationMessage)).toContain('@');
    expect(posts).toEqual([]);
  });

  test('AUTH-011 a double click on Sign In signs in only once', async ({ page }) => {
    await page.goto('/auth/login');
    await page.locator('input[type=email]').fill(USERS.ravindu);
    await page.locator('input[type=password]').fill(PASSWORD);
    const button = page.locator('button[type=submit]');
    await button.dblclick();
    await acceptDeviceLimit(page); // Ravindu may still be signed in from an earlier test
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
    const id = await employeeId(admin, USERS.ravindu);
    expect(await activeSessions(admin, id)).toHaveLength(1);
  });

  test('AUTH-012 a deactivated employee cannot sign in', async ({ page }) => {
    const mike = await employeeId(hr, USERS.mike);
    expect((await hr.api.patch(`/employees/${mike}/status`, { params: { value: 'INACTIVE' } })).ok()).toBeTruthy();
    try {
      await submitLogin(page, USERS.mike);
      await expect(page.getByRole('alert').or(page.getByText(/deactivated/i)).first()).toBeVisible();
      await expect(page).toHaveURL(/\/auth\/login/);
    } finally {
      await hr.api.patch(`/employees/${mike}/status`, { params: { value: 'ACTIVE' } });
    }
  });

  test('AUTH-013 an invited employee who has not set a password cannot sign in', async ({ page }) => {
    const pending = await createEmployee(hr, 'pending01', false);
    await submitLogin(page, pending.email);
    await expect(page).toHaveURL(/\/auth\/login/);
    await expect(page.getByRole('alert').or(loginError(page)).first()).toBeVisible();
    expect((await (await hr.api.get(`/employees/${pending.id}`)).json()).status).toBe('PENDING');
  });

  test('AUTH-014 five wrong passwords pause the account, even for the right password', async ({ page }) => {
    const user = await createEmployee(hr, 'throttle01');
    for (let i = 1; i <= 5; i++) {
      await submitLogin(page, user.email, `Wrong#${i}`);
      await expect(page.locator('button[type=submit]')).toBeEnabled();
    }
    await submitLogin(page, user.email, user.password);
    await expect(page.getByText(/Too many failed sign-in attempts for this account\. Try again in \d+ minutes?, or reset your password\./)).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('AUTH-015 a successful sign-in clears the failed-attempt counter', async ({ page }) => {
    const user = await createEmployee(hr, 'throttle02');
    const wrongFour = async () => {
      for (let i = 1; i <= 4; i++) {
        await submitLogin(page, user.email, `Wrong#${i}`);
        await expect(loginError(page)).toBeVisible();
      }
    };
    await wrongFour();
    await submitLogin(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
    await page.getByRole('button', { name: 'Open user menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
    await wrongFour();
    await submitLogin(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
  });

  test('AUTH-016 one wrong password shows the normal message, then the right one works', async ({ page }) => {
    await submitLogin(page, USERS.priya, 'wrong-once');
    await expect(loginError(page)).toBeVisible();
    await expect(page.getByText(/Too many failed/)).toHaveCount(0);
    await submitLogin(page, USERS.priya);
    await acceptDeviceLimit(page); // Sarah is signed in elsewhere: confirm signing that device out
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
  });
});

test.describe('Staying signed in', () => {
  test('AUTH-017 the session survives a page refresh', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.goto('/dashboard/employee/progress');
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard\/employee\/progress/);
    await page.goto('/dashboard/employee/series');
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard\/employee\/series/);
    await expect(page.locator('main')).not.toContainText('Loading');
  });

  test('AUTH-018 the session survives closing and reopening the browser (Keep me signed in ticked)', async ({ browser }) => {
    let ctx = await otherBrowser(browser);
    const page = await ctx.newPage();
    await submitLogin(page, USERS.hrAcme, PASSWORD, { remember: true });
    await expect(page).toHaveURL(/\/dashboard\/hr/);
    ctx = await reopenBrowser(browser, ctx);
    const again = await ctx.newPage();
    await again.goto('/dashboard/hr');
    await expect(again).toHaveURL(/\/dashboard\/hr$/);
    await ctx.close();
  });

  test('AUTH-019 pages keep working after the backend access token expires', async ({ page }) => {
    test.skip(!SHORT, SHORT_REASON);
    test.setTimeout(4 * 60_000);
    await login(page, USERS.hrAcme);
    await page.goto('/dashboard/hr/employees');
    await page.waitForTimeout(75_000); // longer than the 60s access token
    for (const path of ['/dashboard/hr/analytics', '/dashboard/hr/employees']) {
      const failed: number[] = [];
      page.on('response', (r) => { if (/\/api\/backend\//.test(r.url()) && [401, 403].includes(r.status())) failed.push(r.status()); });
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(path));
      await page.waitForLoadState('networkidle');
      expect(failed, `${path} backend calls`).toEqual([]);
    }
  });

  test('AUTH-020 an expired sign-in sends the user to the login page with an explanation', async ({ page }) => {
    test.skip(!SHORT, SHORT_REASON);
    test.setTimeout(8 * 60_000);
    await login(page, USERS.sarah);
    await page.waitForTimeout(310_000); // past the 300s refresh token
    await page.goto('/dashboard/employee/progress').catch(() => undefined);
    await expect(page).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
    await expect(page.getByText(/session expired|sign in again|signed out/i).first()).toBeVisible();
  });

  test('AUTH-021 an idle page notices its device was signed out elsewhere', async ({ page }) => {
    test.setTimeout(3 * 60_000);
    const restore = await withDevicePolicy(admin, { employeeMaxDevices: 2, limitMode: 'SIGN_OUT_OLDEST' });
    try {
      await login(page, USERS.sarah);
      const other = await apiLogin(USERS.sarah, 'e2e-auth021-b');
      const mine: { id: string; current: boolean }[] = await (await other.api.get('/sessions/me')).json();
      const browserA = mine.find((s) => !s.current)!;
      expect((await other.api.delete(`/sessions/me/${browserA.id}`)).ok()).toBeTruthy();
      await expect(page).toHaveURL(/\/auth\/login/, { timeout: 120_000 });
      await expect(page.getByText('This device was signed out from another device.')).toBeVisible();
    } finally {
      await restore();
    }
  });
});

test.describe('Signing out and protected pages', () => {
  test('AUTH-022 sign-out ends the session; Back and direct URLs go to login', async ({ page }) => {
    await login(page, USERS.sarah);
    await page.getByRole('button', { name: 'Open user menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
    await page.goBack().catch(() => undefined);
    await expect(page).toHaveURL(/\/auth\/login/);
    await page.goto('/dashboard/employee/progress');
    await expect(page).toHaveURL(/\/auth\/login/);
    await expect(page.getByText('My Progress')).toHaveCount(0);
  });

  test('AUTH-023 sign-out also ends the device session on the server', async ({ page }) => {
    const restore = await withDevicePolicy(admin, { hrMaxDevices: 3 });
    try {
      const b = await apiLogin(USERS.hrAcme, 'e2e-auth023-b');
      await login(page, USERS.hrAcme);
      const before: unknown[] = await (await b.api.get('/sessions/me')).json();
      await page.getByRole('button', { name: 'Open user menu' }).click();
      await page.getByRole('menuitem', { name: 'Sign Out' }).click();
      await expect(page).toHaveURL(/\/auth\/login/);
      await expect.poll(async () => ((await (await b.api.get('/sessions/me')).json()) as unknown[]).length)
        .toBe(before.length - 1);
    } finally {
      await restore();
    }
  });

  test('AUTH-024 a signed-out visitor opening a protected URL is sent to login', async ({ page }) => {
    for (const path of ['/dashboard/hr/employees', '/dashboard/admin/users', '/dashboard/employee/progress']) {
      const res = await page.goto(path);
      await expect(page, path).toHaveURL(/\/auth\/login/);
      expect(await res?.text() ?? '', `${path} leaks no page data`).not.toMatch(/sarah\.johnson|Employees roster/i);
    }
  });

  test('AUTH-025 the site root sends each role to its own home', async ({ browser }) => {
    const homes: [string, RegExp][] = [
      [USERS.admin, /\/dashboard\/admin$/],
      [USERS.hrAcme, /\/dashboard\/hr$/],
      [USERS.sarah, /\/dashboard\/employee\//],
    ];
    for (const [email, home] of homes) {
      const ctx = await otherBrowser(browser);
      const page = await ctx.newPage();
      await login(page, email);
      for (const path of ['/', '/dashboard']) {
        await page.goto(path);
        await expect(page, `${email} ${path}`).toHaveURL(home);
      }
      await ctx.close();
    }
  });

  test('AUTH-026 Back and Forward after sign-in do not break', async ({ page }) => {
    await login(page, USERS.hrAcme);
    await page.goBack();
    await expect(page).toHaveURL(/\/auth\/login|\/dashboard\/hr/);
    await page.goForward();
    await expect(page).toHaveURL(/\/dashboard\/hr/);
    await expect(page.getByRole('heading', { name: /^Good / })).toBeVisible();
  });
});

test.describe('Device limits', () => {
  test('AUTH-027 at a limit of 1, a second device is told which device will be signed out and confirms it', async ({ page, browser }) => {
    const restore = await withDevicePolicy(admin, { employeeMaxDevices: 1, limitMode: 'SIGN_OUT_OLDEST' });
    try {
      await signOutEverywhere(admin, USERS.sarah);
      await login(page, USERS.sarah);
      const b = await otherBrowser(browser);
      const pageB = await b.newPage();
      await submitLogin(pageB, USERS.sarah);

      // Nothing is signed out yet: the page lists the device that would go, already selected.
      await expect(pageB.getByText("You're already signed in on another device. Signing in here will sign it out.")).toBeVisible();
      const devices = pageB.getByRole('checkbox');
      await expect(devices).toHaveCount(1);
      await expect(devices.first()).toBeChecked();
      await expect(pageB.getByText('Will be signed out')).toBeVisible();
      await page.goto('/dashboard/employee/progress');
      await expect(page).toHaveURL(/\/dashboard\/employee\/progress/);

      // Unticking it leaves nothing to sign out, so the button waits.
      await devices.first().uncheck();
      await expect(confirmDeviceSignOut(pageB)).toBeDisabled();
      await devices.first().check();
      await confirmDeviceSignOut(pageB).click();
      await expect(pageB).toHaveURL(/\/dashboard\/employee\//);

      await page.goto('/dashboard/employee/progress').catch(() => undefined);
      await expect(page).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
      await expect(page.getByText('This device was signed out from another device.')).toBeVisible();
      await b.close();
    } finally {
      await restore();
    }
  });

  test('AUTH-028 a blocked sign-in only lists the devices; it can\'t sign one out, an admin can', async ({ page, browser }) => {
    const restore = await withDevicePolicy(admin, { employeeMaxDevices: 1, limitMode: 'BLOCK_NEW' });
    try {
      await signOutEverywhere(admin, USERS.sarah);
      await login(page, USERS.sarah);
      const b = await otherBrowser(browser);
      const pageB = await b.newPage();
      await submitLogin(pageB, USERS.sarah);

      await expect(pageB.getByText(/only one is allowed.*ask your administrator/)).toBeVisible();
      await expect(pageB.getByRole('list', { name: "Devices you're signed in on" }).getByRole('listitem')).toHaveCount(1);
      await expect(pageB.getByRole('checkbox')).toHaveCount(0);
      await expect(confirmDeviceSignOut(pageB)).toHaveCount(0);

      // Trying again changes nothing while the other device is signed in.
      await pageB.getByRole('button', { name: 'Try again' }).click();
      await expect(pageB.getByText(/only one is allowed/)).toBeVisible();
      await expect(pageB).toHaveURL(/\/auth\/login/);

      // Even sent straight to the API, a chosen device isn't signed out.
      const id = await employeeId(admin, USERS.sarah);
      const [held] = await activeSessions(admin, id);
      const direct = await (await apiLoginRaw(USERS.sarah, [held.id])).json();
      expect(direct.code).toBe('SESSION_LIMIT_REACHED');
      expect(direct.mode).toBe('BLOCK_NEW');
      expect(await activeSessions(admin, id)).toHaveLength(1);

      // An admin signs that device out; now the sign-in goes through.
      expect((await admin.api.delete(`/sessions/users/${id}/${held.id}`)).ok()).toBeTruthy();
      await pageB.getByRole('button', { name: 'Try again' }).click();
      await expect(pageB).toHaveURL(/\/dashboard\/employee\//);
      await page.goto('/dashboard/employee/progress').catch(() => undefined);
      await expect(page).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
      await b.close();
    } finally {
      await restore();
    }
  });

  test('AUTH-036 at a limit of 2, the least recently used device is suggested but the user may pick another', async ({ browser }) => {
    const restore = await withDevicePolicy(admin, { employeeMaxDevices: 2, limitMode: 'SIGN_OUT_OLDEST' });
    try {
      await signOutEverywhere(admin, USERS.sarah);
      const older = await apiLogin(USERS.sarah, 'e2e-auth036-older');
      await new Promise((r) => setTimeout(r, 1100));
      const newer = await apiLogin(USERS.sarah, 'e2e-auth036-newer');
      expect(await activeSessions(admin, await employeeId(admin, USERS.sarah))).toHaveLength(2);

      const b = await otherBrowser(browser);
      const pageB = await b.newPage();
      await submitLogin(pageB, USERS.sarah);
      await expect(pageB.getByText(/signed in on 2 devices, the most allowed/)).toBeVisible();
      const boxes = pageB.getByRole('checkbox');
      await expect(boxes).toHaveCount(2);
      // Oldest first, and it's the one selected.
      await expect(boxes.nth(0)).toBeChecked();
      await expect(boxes.nth(1)).not.toBeChecked();

      // Keep the older device, sign out the newer one instead.
      await boxes.nth(0).uncheck();
      await boxes.nth(1).check();
      await confirmDeviceSignOut(pageB).click();
      await expect(pageB).toHaveURL(/\/dashboard\/employee\//);

      expect((await older.api.get('/sessions/me')).status(), 'the older device stays signed in').toBe(200);
      expect((await newer.api.get('/sessions/me')).status(), 'the chosen device is signed out').toBe(401);
      await b.close();
    } finally {
      await restore();
    }
  });

  test('AUTH-029 signing in again on the same browser reuses its device slot', async ({ page }) => {
    const restore = await withDevicePolicy(admin, { employeeMaxDevices: 1, limitMode: 'BLOCK_NEW' });
    try {
      await signOutEverywhere(admin, USERS.sarah);
      await login(page, USERS.sarah);
      const tab = await page.context().newPage();
      await submitLogin(tab, USERS.sarah);
      await expect(tab).toHaveURL(/\/dashboard\/employee\//);
      const id = await employeeId(admin, USERS.sarah);
      expect(await activeSessions(admin, id)).toHaveLength(1);
    } finally {
      await restore();
    }
  });

  test('AUTH-030 a limit of 0 allows any number of devices', async ({ browser }) => {
    const restore = await withDevicePolicy(admin, { hrMaxDevices: 0 });
    try {
      const contexts = await Promise.all([1, 2, 3].map(() => otherBrowser(browser)));
      for (const ctx of contexts) await login(await ctx.newPage(), USERS.hrAcme);
      for (const ctx of contexts) {
        const page = ctx.pages()[0];
        await page.goto('/dashboard/hr/employees');
        await expect(page).toHaveURL(/\/dashboard\/hr\/employees/);
      }
      const users: { id: string; email: string }[] = await (await admin.api.get('/users')).json();
      const hrId = users.find((u) => u.email === USERS.hrAcme)!.id;
      expect((await activeSessions(admin, hrId)).length).toBeGreaterThanOrEqual(3);
      await Promise.all(contexts.map((c) => c.close()));
    } finally {
      await restore();
    }
  });
});

test.describe('Keep me signed in', () => {
  test('AUTH-031 ticked: the sign-in survives closing the browser', async ({ browser }) => {
    let ctx = await otherBrowser(browser);
    const page = await ctx.newPage();
    await submitLogin(page, USERS.sarah, PASSWORD, { remember: true });
    await acceptDeviceLimit(page); // Sarah is signed in elsewhere: confirm signing that device out
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
    ctx = await reopenBrowser(browser, ctx);
    const again = await ctx.newPage();
    await again.goto('/dashboard');
    await expect(again).toHaveURL(/\/dashboard\/employee\//);
    await ctx.close();
  });

  test('AUTH-032 unticked: the sign-in ends when the browser is closed', async ({ browser }) => {
    let ctx = await otherBrowser(browser);
    const page = await ctx.newPage();
    await submitLogin(page, USERS.sarah);
    await acceptDeviceLimit(page); // Sarah is signed in elsewhere: confirm signing that device out
    await expect(page).toHaveURL(/\/dashboard\/employee\//);
    ctx = await reopenBrowser(browser, ctx);
    const again = await ctx.newPage();
    await again.goto('/dashboard');
    await expect(again).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
    await expect(again.getByText('You were signed out because the browser was closed. Tick "Keep me signed in" to stay signed in.')).toBeVisible();
    await expect(again.getByText('My Progress')).toHaveCount(0);
    await ctx.close();
  });

  test('AUTH-033 unticked: the sign-in ends after 12 hours even with the browser open', async ({ page }) => {
    test.skip(!SHORT, SHORT_REASON);
    test.setTimeout(4 * 60_000);
    await login(page, USERS.ravindu);
    // Short-token run: the suite's admin token from beforeAll has long expired by now.
    const id = await employeeId(await apiLogin(USERS.admin, 'e2e-auth033'), USERS.ravindu);
    const hours = Number(sql(`select extract(epoch from (expires_at - created_at)) / 3600 from user_sessions
      where user_id = '${id}' and revoked_at is null order by created_at desc limit 1`));
    expect(hours, 'session lifetime in hours').toBeCloseTo(12, 0);
    sql(`update user_sessions set expires_at = now() - interval '1 minute' where user_id = '${id}' and revoked_at is null;
         update refresh_tokens set expires_at = now() - interval '1 minute' where user_id = '${id}';`);
    await page.waitForTimeout(75_000); // past the 60s access token
    await page.goto('/dashboard/employee/progress').catch(() => undefined);
    await expect(page).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
  });

  test('AUTH-034 a browser-closed sign-in also ends the device session on the server', async ({ browser }) => {
    const restore = await withDevicePolicy(admin, { employeeMaxDevices: 2, limitMode: 'SIGN_OUT_OLDEST' });
    try {
      let a = await otherBrowser(browser);
      const pageA = await a.newPage();
      await submitLogin(pageA, USERS.sarah);
      await expect(pageA).toHaveURL(/\/dashboard\/employee\//);
      const b = await apiLogin(USERS.sarah, 'e2e-auth034-b');
      const before: unknown[] = await (await b.api.get('/sessions/me')).json();
      expect(before).toHaveLength(2);
      a = await reopenBrowser(browser, a);
      const again = await a.newPage();
      await again.goto('/dashboard');
      await expect(again).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
      await expect.poll(async () => ((await (await b.api.get('/sessions/me')).json()) as unknown[]).length).toBe(1);
      await a.close();
    } finally {
      await restore();
    }
  });

  test('AUTH-035 the checkbox is unticked by default and works from the keyboard and its label', async ({ page }) => {
    await page.goto('/auth/login');
    const box = page.getByLabel('Keep me signed in');
    await expect(box).not.toBeChecked();
    await box.focus();
    await expect(box).toBeFocused();
    await page.keyboard.press('Space');
    await expect(box).toBeChecked();
    await page.getByText('Keep me signed in', { exact: true }).click();
    await expect(box).not.toBeChecked();
  });
});
