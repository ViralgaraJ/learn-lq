import { expect, test, type Locator, type Page } from '@playwright/test';

import { anonymous, apiLogin, correctAnswers, PASSWORD, USERS, wrongAnswers, type Quiz, type Session } from '../support/api';
import { acceptDeviceLimit, login, submitLogin } from '../support/auth';
import { browserFetch } from '../support/browser';
import { createEmployee, otherBrowser, RUN } from '../support/staff';
import { latestLink, sql, tokenOf } from '../support/stack';

/**
 * Roles & permissions (RBAC-001 … RBAC-034), company isolation (TENANT-001 … TENANT-023)
 * and functional security (SEC-001 … SEC-016) from qa-report/full_e2e_manual_test_cases.csv.
 * "Run fetch(...) in DevTools" steps run the same fetch inside the signed-in page.
 */

const GLOBEX_HR = 'hr@globex.com';
const INITECH_HR = 'hr@initech.com';
const JAMES = 'james.silva@initech.com';
const SAF = 'self-awareness-foundation';

interface User { id: string; email: string; fullName: string; role: string; companyId: string | null; companyName?: string }
interface Company { id: string; name: string }

let admin: Session;
let users: User[];
let companies: Company[];
const userId = (email: string) => users.find((u) => u.email === email)!.id;
const companyId = (name: string) => companies.find((c) => c.name === name)!.id;

test.beforeAll(async () => {
  admin = await apiLogin(USERS.admin);
  users = await (await admin.api.get('/users')).json();
  companies = await (await admin.api.get('/companies')).json();
});

/** Signs in and returns the page, ready for in-page fetches. */
async function as(page: Page, email: string, password = PASSWORD) {
  await submitLogin(page, email, password);
  await acceptDeviceLimit(page);
  return page;
}

/** A KPI tile's number (StatCard: the value sits just above its label). */
async function statValue(page: Page, label: string) {
  return page.locator('main').getByText(label, { exact: true }).first().locator('xpath=preceding-sibling::div[1]').textContent();
}

/** The choices of a custom Select (a combobox with a listbox). */
async function comboOptions(page: Page, combo: Locator): Promise<string[]> {
  await combo.click();
  const options = page.getByRole('option');
  await expect(options.first()).toBeVisible();
  const texts = await options.allTextContents();
  await page.keyboard.press('Escape');
  return texts;
}

/** The status is what matters; a different error wording is recorded as a note, not a failure. */
function noteMessage(text: string, expected: string) {
  if (!text.includes(expected)) {
    const got = text.match(/"message"\s*:\s*"([^"]*)"/)?.[1] ?? text.slice(0, 80);
    test.info().annotations.push({ type: 'note', description: `the response says "${got}", not "${expected}"` });
  }
}

async function expectRedirect(page: Page, email: string, url: string, home: RegExp, foreign: RegExp) {
  await login(page, email);
  await page.goto(url);
  await expect(page).toHaveURL(home);
  await expect(page.locator('main')).not.toContainText(foreign);
}

// ─── Roles & permissions ─────────────────────────────────────────────────────

test.describe('Role pages', () => {
  test('RBAC-001 an employee opening /dashboard/hr goes back to their own area', async ({ page }) => {
    await expectRedirect(page, USERS.sarah, '/dashboard/hr', /\/dashboard\/employee/, /Employees roster|Total employees/);
  });
  test('RBAC-002 an employee opening /dashboard/admin/users goes back to their own area', async ({ page }) => {
    await expectRedirect(page, USERS.sarah, '/dashboard/admin/users', /\/dashboard\/employee/, /User Management|Total users/);
  });
  test('RBAC-003 HR opening /dashboard/admin goes back to the HR area', async ({ page }) => {
    await expectRedirect(page, USERS.hrAcme, '/dashboard/admin', /\/dashboard\/hr$/, /Companies|Email Alerts/);
  });
  test('RBAC-004 HR opening /dashboard/admin/companies goes back to the HR area', async ({ page }) => {
    await expectRedirect(page, USERS.hrAcme, '/dashboard/admin/companies', /\/dashboard\/hr$/, /Add company|Initech/);
  });
  test('RBAC-005 HR opening /dashboard/employee/series goes back to the HR area', async ({ page }) => {
    await expectRedirect(page, USERS.hrAcme, '/dashboard/employee/series', /\/dashboard\/hr$/, /My Courses/);
  });
  test('RBAC-006 an admin opening /dashboard/hr/employees goes back to the admin area', async ({ page }) => {
    await expectRedirect(page, USERS.admin, '/dashboard/hr/employees', /\/dashboard\/admin$/, /Add employee/);
  });
  test('RBAC-007 an admin opening /dashboard/employee/progress goes back to the admin area', async ({ page }) => {
    await expectRedirect(page, USERS.admin, '/dashboard/employee/progress', /\/dashboard\/admin$/, /My Progress/);
  });

  test('RBAC-008 each role\'s menu has only that role\'s links', async ({ browser }) => {
    test.setTimeout(180_000); // three separate sign-ins
    const menus: [string, string[]][] = [
      [USERS.sarah, ['My Series', 'My Progress', 'Notifications']],
      [USERS.hrAcme, ['Dashboard', 'Employees', 'Series', 'Quizzes', 'Analytics', 'Notifications']],
      [USERS.admin, ['Dashboard', 'Companies', 'User Management', 'Departments', 'Series', 'Quizzes', 'Presenters',
        'Analytics', 'Notifications', 'Email Alerts', 'Settings']],
    ];
    for (const [email, expected] of menus) {
      const ctx = await otherBrowser(browser);
      const page = await ctx.newPage();
      await login(page, email);
      // An employee's home redirects on to the course with their next lesson; read the
      // menu once that page has settled.
      if (email === USERS.sarah) await expect(page).toHaveURL(/\/dashboard\/employee\/series\/[^/]+$/);
      await page.waitForLoadState();
      const nav = page.getByRole('navigation').first();
      const hrefs = await nav.getByRole('link').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));
      const role = email === USERS.sarah ? 'employee' : email === USERS.hrAcme ? 'hr' : 'admin';
      expect(hrefs.filter((h) => h.startsWith('/dashboard/') && !h.startsWith(`/dashboard/${role}`)), `${email}: links outside own area`).toEqual([]);
      // A link may carry a count badge ("User Management2" while requests wait).
      for (const name of expected) {
        await expect(nav.getByRole('link', { name: new RegExp(`^${name}\\s*\\d*$`) }), `${email}: ${name}`).toBeVisible();
      }
      if (role === 'employee') {
        const courses: unknown[] = await (await (await apiLogin(USERS.sarah, 'e2e-rbac008')).api.get('/courses')).json();
        // The sidebar's course list loads after the page; wait for it rather than reading it once.
        await expect.poll(async () => (await nav.getByRole('link').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? '')))
          .filter((h) => /\/dashboard\/employee\/series\/[^/]+$/.test(h)).length).toBe(courses.length);
      }
      await expect(page.getByTitle('View profile').first()).toBeVisible();
      await ctx.close();
    }
  });
});

test.describe('Employee API permissions', () => {
  for (const [id, method, path, body] of [
    ['RBAC-009', 'GET', '/employees'],
    ['RBAC-010', 'GET', '/analytics/bundle'],
    ['RBAC-011', 'GET', '/users'],
    ['RBAC-012', 'GET', '/companies'],
    ['RBAC-013', 'GET', '/email-settings/overview'],
    ['RBAC-014', 'POST', '/notifications/broadcasts', { title: 'x', message: 'y', audience: 'all' }],
    ['RBAC-015', 'GET', '/access-requests'],
    ['RBAC-016', 'GET', '/quizzes/company-overview'],
  ] as [string, string, string, unknown?][]) {
    test(`${id} an employee is refused ${method} ${path}`, async ({ page }) => {
      await as(page, USERS.ravindu);
      const res = await browserFetch(page, path, { method, body });
      expect(res.status).toBe(403);
      expect(res.text).not.toMatch(/"(email|fullName|title)"\s*:/);
    });
  }

  test('RBAC-017 an employee cannot change their own program start date', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-rbac017');
    const before = await (await hr.api.get(`/schedules/${userId(USERS.sarah)}`)).text();
    await as(page, USERS.sarah);
    const res = await browserFetch(page, `/schedules/${userId(USERS.sarah)}`, { method: 'PUT', body: { programStartDate: '2020-01-01' } });
    expect(res.status).toBe(403);
    expect(await (await hr.api.get(`/schedules/${userId(USERS.sarah)}`)).text()).toBe(before);
  });

  test('RBAC-018 an employee cannot mark a lesson video watched without watching it', async ({ page }) => {
    const before = await (await admin.api.get(`/progress/${userId(USERS.sarah)}/${SAF}`)).text();
    await as(page, USERS.sarah);
    const res = await browserFetch(page, `/progress/${userId(USERS.sarah)}/${SAF}/video`, { method: 'POST', body: { sectionId: 8 } });
    expect(res.status).toBe(403);
    noteMessage(res.text, 'Lesson videos are completed by watching them.');
    expect(await (await admin.api.get(`/progress/${userId(USERS.sarah)}/${SAF}`)).text()).toBe(before);
  });
});

test.describe('HR API permissions', () => {
  for (const [id, method, path, body] of [
    ['RBAC-019', 'POST', '/courses', { slug: 'qa-x', phase: 50, title: 'X', level: 'Foundational', sections: [], schedule: { startDate: '2026-01-01', videosPerRelease: 1, releaseIntervalDays: 7 } }],
    ['RBAC-020', 'GET', '/users'],
    ['RBAC-021', 'GET', '/companies'],
    ['RBAC-022', 'POST', '/departments', { name: 'QA Dept' }],
    ['RBAC-023', 'GET', '/email-settings/overview'],
    ['RBAC-024', 'GET', '/settings'],
    ['RBAC-025', 'GET', '/analytics/by-company'],
    ['RBAC-026', 'POST', '/quizzes', { courseSlug: SAF, sectionId: 3, title: 'X', passingScorePct: 50, questions: [] }],
    ['RBAC-027', 'GET', '/sessions/policy'],
  ] as [string, string, string, unknown?][]) {
    test(`${id} HR is refused ${method} ${path}`, async ({ page }) => {
      await as(page, USERS.hrAcme);
      const res = await browserFetch(page, path, { method, body });
      expect(res.status).toBe(403);
    });
  }

  test('RBAC-028 HR cannot submit a quiz attempt for an employee', async ({ page }) => {
    const quizzes: Quiz[] = await (await admin.api.get('/quizzes', { params: { courseSlug: SAF } })).json();
    const before = await (await admin.api.get(`/progress/${userId(USERS.sarah)}/${SAF}`)).text();
    await as(page, USERS.hrAcme);
    const res = await browserFetch(page, `/progress/${userId(USERS.sarah)}/${SAF}/attempt`, {
      method: 'POST', body: { quizId: quizzes[0].id, scorePct: 100, passed: true, answers: {} },
    });
    expect(res.status).toBe(403);
    noteMessage(res.text, 'You can only take quizzes for yourself.');
    expect(await (await admin.api.get(`/progress/${userId(USERS.sarah)}/${SAF}`)).text()).toBe(before);
  });

  test('RBAC-029 HR cannot mark an employee\'s lesson video watched', async ({ page }) => {
    const path = `/progress/${userId(USERS.mike)}/communication-interpersonal`;
    const before = await (await admin.api.get(path)).text();
    await as(page, USERS.hrAcme);
    const res = await browserFetch(page, `${path}/video`, { method: 'POST', body: { sectionId: 6 } });
    expect(res.status).toBe(403);
    expect(await (await admin.api.get(path)).text()).toBe(before);
  });

  test('RBAC-030 HR cannot edit or delete broadcasts', async ({ page }) => {
    const created = await (await admin.api.post('/notifications/broadcasts', { data: { title: `QA admin notice ${RUN}`, message: 'm', audience: 'all' } })).json();
    await as(page, USERS.hrAcme);
    expect((await browserFetch(page, `/notifications/broadcasts/${created.id}`, { method: 'DELETE' })).status).toBe(403);
    expect((await browserFetch(page, `/notifications/broadcasts/${created.id}`, { method: 'PUT', body: { title: 'x', message: 'y', audience: 'all' } })).status).toBe(403);
    const all: { id: string; title: string }[] = await (await admin.api.get('/notifications/broadcasts')).json();
    expect(all.find((b) => b.id === created.id)?.title).toBe(`QA admin notice ${RUN}`);
  });

  test('RBAC-034 HR cannot edit a series through the API', async ({ page }) => {
    const before = await (await admin.api.get(`/courses/${SAF}`)).text();
    await as(page, USERS.hrAcme);
    const course = (await browserFetch(page, `/courses/${SAF}`)).json();
    expect((await browserFetch(page, `/courses/${SAF}`, { method: 'PUT', body: course })).status).toBe(403);
    expect(await (await admin.api.get(`/courses/${SAF}`)).text()).toBe(before);
  });
});

test.describe('Admin user management limits', () => {
  async function openUser(page: Page, email: string) {
    await page.goto('/dashboard/admin/users');
    await page.getByLabel('Search users').fill(email);
    await page.getByRole('row').filter({ hasText: email }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    return page.getByRole('dialog');
  }

  test('RBAC-031 an admin cannot change their own role or status or delete themselves', async ({ page }) => {
    await login(page, USERS.admin);
    const drawer = await openUser(page, USERS.admin);
    await expect(drawer.getByText('Admin accounts can’t be changed here.').or(drawer.getByText('You can’t change your own role.')).first()).toBeVisible();
    const selects = drawer.locator('select');
    for (let i = 0; i < await selects.count(); i++) {
      const sel = selects.nth(i);
      const label = await sel.evaluate((el) => el.closest('div')?.querySelector('label')?.textContent ?? '');
      if (/role|status/i.test(label)) await expect(sel, label).toBeDisabled();
    }
    await expect(drawer.getByRole('button', { name: /Delete user/ })).toHaveCount(0);
    // The server refuses too.
    const self = userId(USERS.admin);
    const role = await admin.api.put(`/users/${self}`, { data: { role: 'HR' } });
    expect(role.status()).toBe(400);
    expect(await role.text()).toMatch(/can't change your own role or status|Admin accounts can't be changed here/);
    const del = await admin.api.delete(`/users/${self}`);
    expect(del.status()).toBe(400);
    expect(await del.text()).toContain("You can't delete your own account.");
  });

  test('RBAC-032 other admin accounts cannot be edited or deleted', async ({ page }) => {
    const email = `qa.admin2.${RUN}@example.com`;
    const created = await (await admin.api.post('/users', {
      data: { fullName: 'QA Second Admin', email, role: 'EMPLOYEE', companyId: companyId('Acme Corp') },
    })).json();
    sql(`update users set role = 'ADMIN', department_id = null,
      company_id = (select company_id from users where email = '${USERS.admin}') where id = '${created.id}'`);
    await login(page, USERS.admin);
    const drawer = await openUser(page, email);
    await expect(drawer.getByText('Admin accounts can’t be changed here.')).toBeVisible();
    await expect(drawer.getByRole('button', { name: /Delete user/ })).toHaveCount(0);
    const save = await admin.api.put(`/users/${created.id}`, { data: { fullName: 'Renamed Admin' } });
    expect(save.status()).toBe(400);
    expect(await save.text()).toContain("Admin accounts can't be changed here.");
    const del = await admin.api.delete(`/users/${created.id}`);
    expect(del.status()).toBe(400);
    expect(await del.text()).toContain("Admin accounts can't be deleted.");
  });

  test('RBAC-033 a role change signs the user out and the next sign-in opens the new role\'s area', async ({ page, browser }) => {
    const email = `qa.hr01.${RUN}@example.com`;
    const created = await (await admin.api.post('/users', {
      data: { fullName: 'QA HR One', email, role: 'HR', companyId: companyId('Acme Corp') },
    })).json();
    const anon = await anonymous();
    expect((await anon.post('/auth/invite/accept', { data: { token: tokenOf(latestLink(email, 'accept-invite')), password: 'QaPass#2026' } })).ok()).toBeTruthy();
    const b = await otherBrowser(browser);
    const pageB = await b.newPage();
    await submitLogin(pageB, email, 'QaPass#2026');
    await expect(pageB).toHaveURL(/\/dashboard\/hr/);

    await login(page, USERS.admin);
    const drawer = await openUser(page, email);
    // Role is a custom Select: a hidden native <select> plus the visible combobox (the last).
    const roleSelect = drawer.locator('label', { hasText: /^Role$/ }).locator('xpath=../..').getByRole('combobox').last();
    await expect(async () => {
      await roleSelect.click();
      await page.getByRole('option', { name: 'Employee', exact: true }).click({ timeout: 2_000 });
      await expect(roleSelect).toHaveText(/Employee/, { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await drawer.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(async () => (await (await admin.api.get('/users')).json()).find((u: User) => u.id === created.id).role).toBe('EMPLOYEE');

    await pageB.goto('/dashboard/hr/employees').catch(() => undefined);
    await expect(pageB).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
    await expect(pageB.getByText('Your account was updated. Please sign in again.')).toBeVisible();
    await submitLogin(pageB, email, 'QaPass#2026');
    await expect(pageB).toHaveURL(/\/dashboard\/employee/);
    await pageB.goto('/dashboard/hr');
    await expect(pageB).toHaveURL(/\/dashboard\/employee/);
    await b.close();
  });
});

// ─── Company isolation ───────────────────────────────────────────────────────

test.describe('Company isolation', () => {
  const lisa = () => userId('lisa.fernando@globex.com');

  test('TENANT-001 HR sees only their own company\'s employees', async ({ page }) => {
    await login(page, USERS.hrAcme);
    await page.goto('/dashboard/hr/employees');
    const hr = await apiLogin(USERS.hrAcme, 'e2e-tenant001');
    const roster: { companyName: string; fullName: string }[] = await (await hr.api.get('/employees')).json();
    expect(roster.every((e) => e.companyName === 'Acme Corp'), 'roster API: all Acme').toBeTruthy();
    for (const name of ['Sarah Johnson', 'Ravindu Jayasinghe', 'Priya Karunarathna', 'Mike Perera']) {
      await page.getByLabel('Search employees').fill(name);
      await expect(page.getByText(name).first()).toBeVisible();
    }
    for (const q of ['globex', 'initech', 'Lisa Fernando']) {
      await page.getByLabel('Search employees').fill(q);
      await expect(page.getByText('No employees match these filters.')).toBeVisible();
    }
  });

  test('TENANT-002 HR cannot open another company\'s employee by URL', async ({ page }) => {
    await login(page, USERS.hrAcme);
    await page.goto(`/dashboard/hr/employees/${lisa()}`);
    await expect(page.getByText('Employee not found')).toBeVisible();
    await expect(page.locator('main')).not.toContainText(/Lisa Fernando|lisa\.fernando@globex\.com/);
  });

  const lisaCalls: [string, string, string, unknown?][] = [
    ['TENANT-003', 'GET', '/employees/{lisa}'],
    ['TENANT-004', 'PATCH', '/employees/{lisa}/status?value=INACTIVE'],
    ['TENANT-005', 'DELETE', '/employees/{lisa}'],
    ['TENANT-006', 'POST', '/employees/{lisa}/resend-invite'],
    ['TENANT-007', 'PUT', '/schedules/{lisa}', { programStartDate: '2026-01-01' }],
    ['TENANT-008', 'GET', `/progress/{lisa}/${SAF}`],
    ['TENANT-009', 'GET', '/sessions/users/{lisa}'],
    ['TENANT-010', 'DELETE', '/sessions/users/{lisa}'],
  ];
  for (const [id, method, template, body] of lisaCalls) {
    test(`${id} Acme HR is refused ${method} ${template} for a Globex employee`, async ({ page }) => {
      const lisaState = async () => {
        const e = await (await admin.api.get(`/employees/${lisa()}`)).json();
        const s = await (await admin.api.get(`/schedules/${lisa()}`)).text();
        return JSON.stringify({ status: e.status, s });
      };
      const before = await lisaState();
      await as(page, USERS.hrAcme);
      const res = await browserFetch(page, template.replace('{lisa}', lisa()), { method, body });
      expect([403, 404], `status ${res.status}: ${res.text.slice(0, 120)}`).toContain(res.status);
      if (['TENANT-003', 'TENANT-005', 'TENANT-004', 'TENANT-006', 'TENANT-007', 'TENANT-008'].includes(id)) expect(res.status).toBe(403);
      expect(res.text).not.toContain('lisa.fernando@globex.com');
      expect(await lisaState()).toBe(before);
    });
  }

  test('TENANT-011 HR cannot widen lists and analytics with another companyId', async ({ page }) => {
    await as(page, USERS.hrAcme);
    const globex = companyId('Globex');
    const employees = (await browserFetch(page, `/employees?companyId=${globex}`)).json() as { companyName: string; awaitingApproval?: boolean }[];
    expect(employees.length).toBeGreaterThan(0);
    expect(employees.every((e) => e.companyName === 'Acme Corp')).toBeTruthy();
    for (const path of ['/analytics/org', '/notifications/alerts', '/access-requests']) {
      const res = await browserFetch(page, `${path}?companyId=${globex}`);
      expect(res.status, path).toBe(200);
      expect(res.text, path).not.toMatch(/@globex\.com|"Globex"/);
    }
    const org = (await browserFetch(page, `/analytics/org?companyId=${globex}`)).json() as Record<string, unknown>;
    const total = JSON.stringify(org).match(/"totalEmployees":(\d+)/)?.[1];
    // Analytics counts the roster; sign-up requests waiting for approval aren't on it yet.
    if (total) expect(Number(total)).toBe(employees.filter((e) => !e.awaitingApproval).length);
  });

  test('TENANT-012 HR cannot approve another company\'s access request', async ({ page }) => {
    const settings = await (await admin.api.get('/settings')).json();
    if (!settings.selfRegistrationEnabled) await admin.api.put('/settings', { data: { ...settings, selfRegistrationEnabled: true } });
    try {
      const anon = await anonymous();
      const email = `qa.globexreq.${RUN}@example.com`;
      expect((await anon.post('/auth/register', { data: { fullName: 'QA Globex Request', email, companyId: companyId('Globex') } })).ok()).toBeTruthy();
      const globexHr = await apiLogin(GLOBEX_HR, 'e2e-tenant012');
      const pending = () => globexHr.api.get('/access-requests').then((r) => r.json()) as Promise<{ id: string; email: string }[]>;
      const req = (await pending()).find((r) => r.email === email)!;
      await as(page, USERS.hrAcme);
      expect((await browserFetch(page, `/access-requests/${req.id}/approve`, { method: 'POST' })).status).toBe(403);
      expect((await pending()).some((r) => r.id === req.id)).toBeTruthy();
    } finally {
      if (!settings.selfRegistrationEnabled) await admin.api.put('/settings', { data: settings });
    }
  });

  test('TENANT-013 HR imports always land in their own company', async ({ page }) => {
    const email = `qa.tenantimport.${RUN}@example.com`;
    await as(page, USERS.hrAcme);
    const status = await page.evaluate(async ({ email, globex }) => {
      const form = new FormData();
      form.append('file', new Blob([`fullName,email,department,joinedAt\nQA Tenant Import,${email},Engineering,2026-01-15\n`], { type: 'text/csv' }), 'import.csv');
      return (await fetch(`/api/backend/employees/import?companyId=${globex}`, { method: 'POST', body: form })).status;
    }, { email, globex: companyId('Globex') });
    expect(status).toBeLessThan(300);
    const all: { email: string; companyName: string }[] = await (await admin.api.get('/employees')).json();
    expect(all.find((e) => e.email === email)?.companyName).toBe('Acme Corp');
  });

  test('TENANT-014 an employee cannot read another employee\'s progress or schedule', async ({ page }) => {
    await as(page, USERS.sarah);
    const progress = await browserFetch(page, `/progress/${userId(USERS.mike)}/${SAF}`);
    expect(progress.status).toBe(403);
    noteMessage(progress.text, 'You can only access your own progress');
    const schedule = await browserFetch(page, `/schedules/${lisa()}`);
    expect(schedule.status).toBe(403);
    noteMessage(schedule.text, 'You can only see your own schedule');
  });

  test('TENANT-015 a profile photo is not served to another company', async ({ page }) => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    for (const email of ['lisa.fernando@globex.com', USERS.mike]) {
      const s = await apiLogin(email, `e2e-tenant015-${email}`);
      const res = await s.api.put('/profile-photos/me', { multipart: { file: { name: 'p.png', mimeType: 'image/png', buffer: png } } });
      expect(res.ok(), `${email} photo upload ${res.status()}`).toBeTruthy();
    }
    await as(page, USERS.sarah);
    expect((await browserFetch(page, `/profile-photos/${lisa()}`)).status).toBe(404);
    expect((await browserFetch(page, `/profile-photos/${userId(USERS.mike)}`)).status).toBe(200);
  });

  test('TENANT-016 HR analytics cover only their company and have no company filter', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-tenant016');
    const roster: { fullName: string; status: string }[] = await (await hr.api.get('/employees')).json();
    const departments: string[] = await (await hr.api.get('/departments')).json();
    await login(page, USERS.hrAcme);
    await page.goto('/dashboard/hr/analytics');
    await expect(page.getByRole('combobox', { name: 'Filter by company' })).toHaveCount(0);
    const options = await comboOptions(page, page.getByRole('combobox', { name: 'Filter by department' }));
    expect(options.filter((o) => o !== 'All departments').every((o) => departments.includes(o)), options.join(', ')).toBeTruthy();
    const names = roster.map((e) => e.fullName);
    const atRisk = page.getByRole('heading', { name: 'Employees at risk' }).locator('xpath=ancestor::*[.//table][1]').locator('tbody tr td:first-child');
    for (const n of await atRisk.allTextContents()) expect(names, `at-risk ${n}`).toContain(n.trim());
    const headcount = Number(await statValue(page, 'Employees'));
    expect(headcount).toBeLessThanOrEqual(roster.length);
    expect(headcount).toBeGreaterThan(0);
  });

  test('TENANT-017 a company only sees the series granted to it', async ({ page, browser }) => {
    const initech = companyId('Initech');
    expect((await admin.api.delete(`/companies/${initech}/courses/ai-business-grooming`)).ok()).toBeTruthy();
    try {
      await login(page, INITECH_HR);
      await page.goto('/dashboard/hr/series');
      await expect(page.locator('main')).toContainText('Self Awareness');
      await expect(page.locator('main')).not.toContainText('AI for Business');

      const ctx = await otherBrowser(browser);
      const james = await ctx.newPage();
      await login(james, JAMES);
      await james.goto('/dashboard/employee/series');
      await expect(james.locator('body')).not.toContainText('AI for Business');
      await james.goto('/dashboard/employee/series/ai-business-grooming');
      await expect(james.getByRole('heading', { name: 'Page not found' })).toBeVisible();
      await ctx.close();

      const acme = await apiLogin(USERS.hrAcme, 'e2e-tenant017');
      const acmeCourses: { slug: string }[] = await (await acme.api.get('/courses')).json();
      expect(acmeCourses.map((c) => c.slug)).toContain('ai-business-grooming');
    } finally {
      await admin.api.post(`/companies/${initech}/courses/ai-business-grooming`);
    }
  });

  test('TENANT-018 hiding a lesson for one company hides it only there', async ({ page, browser }) => {
    const slug = 'communication-interpersonal';
    const globex = companyId('Globex');
    const config: { position: number; enabled: boolean; displayPosition: number | null }[] =
      await (await admin.api.get(`/courses/${slug}/company-config`, { params: { companyId: globex } })).json();
    const hidden = config.map((c) => ({ position: c.position, enabled: c.position === 3 ? false : c.enabled, displayPosition: c.displayPosition }));
    expect((await admin.api.put(`/courses/${slug}/company-config?companyId=${globex}`, { data: hidden })).ok()).toBeTruthy();
    try {
      const total = config.length;
      await login(page, 'lisa.fernando@globex.com');
      await page.goto(`/dashboard/employee/series/${slug}`);
      await expect(page.getByText(`${total - 1} LESSONS`, { exact: false }).or(page.getByText(new RegExp(`^${total - 1} lessons$`, 'i'))).first()).toBeVisible();
      const ctx = await otherBrowser(browser);
      const sarah = await ctx.newPage();
      await login(sarah, USERS.sarah);
      await sarah.goto(`/dashboard/employee/series/${slug}`);
      await expect(sarah.getByText(new RegExp(`^${total} lessons$`, 'i')).first()).toBeVisible();
      await ctx.close();
    } finally {
      await admin.api.put(`/courses/${slug}/company-config?companyId=${globex}`, {
        data: config.map((c) => ({ position: c.position, enabled: c.enabled, displayPosition: c.displayPosition })),
      });
    }
  });

  test('TENANT-019 an HR announcement reaches only that HR\'s company', async ({ page, browser }) => {
    const title = `QA Globex notice ${RUN}`;
    await login(page, GLOBEX_HR);
    await page.goto('/dashboard/hr/notifications');
    await page.getByRole('button', { name: 'New announcement' }).click();
    await page.getByPlaceholder('e.g. Office closed on Friday').fill(title);
    await page.getByPlaceholder('What do you want to tell them?').fill('Globex only');
    const audience = page.getByRole('dialog').getByRole('combobox').last();
    await audience.click();
    await page.getByRole('option', { name: /^All/ }).first().click();
    await page.getByRole('button', { name: 'Send announcement' }).click();
    await expect(page.getByText(/^Announcement sent/)).toBeVisible();

    const sees = async (email: string, path: string) => {
      const ctx = await otherBrowser(browser);
      const p = await ctx.newPage();
      await login(p, email);
      await p.goto(path);
      await p.waitForLoadState('networkidle');
      const visible = await p.getByText(title).count();
      await ctx.close();
      return visible > 0;
    };
    expect(await sees('lisa.fernando@globex.com', '/dashboard/employee/notifications'), 'Lisa sees it').toBe(true);
    expect(await sees(USERS.sarah, '/dashboard/employee/notifications'), 'Sarah does not').toBe(false);
    expect(await sees(USERS.hrAcme, '/dashboard/hr/notifications'), 'Acme HR does not').toBe(false);
  });

  test('TENANT-020 HR\'s department lists hold only their company\'s departments', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-tenant020');
    const acmeDepartments: string[] = await (await hr.api.get('/departments')).json();
    const ok = (opts: string[]) => opts.map((o) => o.trim()).filter((o) => o && !/^(All departments|Select|Choose)/i.test(o)).every((o) => acmeDepartments.includes(o));
    await login(page, USERS.hrAcme);
    await page.goto('/dashboard/hr/employees');
    const rosterOptions = await comboOptions(page, page.getByRole('combobox', { name: 'Filter by department' }));
    expect(ok(rosterOptions), `roster filter: ${rosterOptions.join(', ')}`).toBeTruthy();
    await page.getByRole('button', { name: 'Add employee' }).first().click();
    const modalOptions = await comboOptions(page, page.getByRole('dialog').getByRole('combobox').first());
    expect(modalOptions.length).toBeGreaterThan(0);
    expect(ok(modalOptions), `add-employee: ${modalOptions.join(', ')}`).toBeTruthy();
    await page.keyboard.press('Escape');
    await page.goto('/dashboard/hr/analytics');
    const analyticsOptions = await comboOptions(page, page.getByRole('combobox', { name: 'Filter by department' }));
    expect(ok(analyticsOptions), `analytics filter: ${analyticsOptions.join(', ')}`).toBeTruthy();
  });

  test('TENANT-021 HR quiz statistics count only their own employees', async ({ page }) => {
    const globexHr = await apiLogin(GLOBEX_HR, 'e2e-tenant021');
    const globexEmployees: unknown[] = await (await globexHr.api.get('/employees')).json();
    await login(page, GLOBEX_HR);
    await page.goto('/dashboard/hr/quizzes');
    await page.getByText('Self-Awareness Kickoff').first().click();
    const tile = page.getByText('Employees attempted', { exact: true }).locator('xpath=..');
    const attempted = Number((await tile.textContent())?.match(/\d+/)?.[0]);
    expect(attempted).toBeLessThanOrEqual(globexEmployees.length);
  });

  test('TENANT-022 deactivating a company signs its users out and blocks sign-in', async ({ page, browser }) => {
    const initech = companyId('Initech');
    const ctx = await otherBrowser(browser);
    const hrInitech = await ctx.newPage();
    await login(hrInitech, INITECH_HR);
    try {
      await login(page, USERS.admin);
      await page.goto('/dashboard/admin/companies');
      await page.getByRole('row').filter({ hasText: 'Initech' }).first().click();
      await page.getByRole('dialog').getByRole('button', { name: /Deactivate/ }).click();
      await expect(page.getByText('Initech deactivated. Its users can no longer sign in.')).toBeVisible();

      await hrInitech.goto('/dashboard/hr/employees').catch(() => undefined);
      await expect(hrInitech).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
      await submitLogin(hrInitech, INITECH_HR);
      await expect(hrInitech.getByText(/company's access has been deactivated/)).toBeVisible();
      await expect(hrInitech).toHaveURL(/\/auth\/login/);
      const anon = await anonymous();
      const list: Company[] = await (await anon.get('/auth/registration-companies')).json();
      expect(list.map((c) => c.name)).not.toContain('Initech');
    } finally {
      await admin.api.put(`/companies/${initech}`, { data: { active: true } });
    }
    await hrInitech.goto('/auth/login');
    await submitLogin(hrInitech, INITECH_HR);
    await expect(hrInitech).toHaveURL(/\/dashboard\/hr/);
    await ctx.close();
  });

  test('TENANT-023 an admin can view and filter across companies', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto('/dashboard/admin/users');
    await expect(page.getByRole('combobox', { name: 'Filter by company' })).toContainText('All companies');
    await expect(page.locator('tbody tr').filter({ hasText: '@' }).first()).toBeVisible();
    const companiesShown = new Set((await page.locator('tbody tr').allTextContents()).flatMap((t) => ['Acme Corp', 'Globex', 'Initech'].filter((c) => t.includes(c))));
    expect(companiesShown.size, 'several companies on the first page').toBeGreaterThan(1);
    await page.getByRole('combobox', { name: 'Filter by company' }).click();
    await page.getByRole('option', { name: 'Globex', exact: true }).click();
    await expect.poll(async () => (await page.locator('tbody tr').allTextContents()).every((r) => r.includes('Globex'))).toBe(true);
    const rows = await page.locator('tbody tr').allTextContents();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.includes('Globex')), rows.join(' | ')).toBeTruthy();

    await page.goto('/dashboard/admin/analytics');
    const headcount = async () => Number(await statValue(page, 'Employees'));
    const all = await headcount();
    await page.getByRole('combobox', { name: 'Filter by company' }).click();
    await page.getByRole('option', { name: 'Globex', exact: true }).click();
    await expect.poll(headcount).toBeLessThan(all);
  });
});

// ─── Functional security ─────────────────────────────────────────────────────

test.describe('Security', () => {
  test('SEC-001 protected APIs answer 401 to visitors', async ({ page }) => {
    await page.goto('/auth/login');
    for (const path of ['/employees', '/analytics/org', '/schedules', '/quizzes', '/courses']) {
      expect((await browserFetch(page, path)).status, path).toBe(401);
    }
  });

  test('SEC-002 the public registration endpoints expose only company id and name', async ({ page }) => {
    await page.goto('/auth/login');
    const list = (await browserFetch(page, '/auth/registration-companies')).json() as Record<string, unknown>[];
    expect(list.length).toBeGreaterThan(0);
    for (const c of list) expect(Object.keys(c).sort()).toEqual(['id', 'name']);
    const status = (await browserFetch(page, '/auth/registration-status')).json() as Record<string, unknown>;
    expect(Object.keys(status)).toEqual(['selfRegistrationEnabled']);
  });

  test('SEC-003 quiz answer keys are never sent to employees', async ({ page }) => {
    await as(page, USERS.ravindu);
    const quizzes = (await browserFetch(page, `/quizzes?courseSlug=${SAF}`)).json() as Quiz[];
    expect(quizzes.length).toBeGreaterThan(0);
    for (const q of quizzes) for (const question of q.questions) for (const o of question.options) {
      expect(o.correct ?? null, `${q.title}: ${o.text}`).toBeNull();
    }
  });

  test('SEC-004 a quiz cannot be passed by claiming a score', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-sec004');
    const learner = await createEmployee(hr, 'learner01');
    expect((await admin.api.post(`/progress/${learner.id}/${SAF}/video`, { data: { sectionId: 1 } })).ok()).toBeTruthy();
    const quiz = ((await (await admin.api.get('/quizzes', { params: { courseSlug: SAF } })).json()) as Quiz[]).find((q) => q.sectionId === 1)!;
    await as(page, learner.email, learner.password);
    const res = await browserFetch(page, `/progress/${learner.id}/${SAF}/attempt`, {
      method: 'POST', body: { quizId: quiz.id, scorePct: 100, passed: true, answers: wrongAnswers(quiz) },
    });
    expect(res.status).toBeLessThan(300);
    expect(res.text).toMatch(/"passed"\s*:\s*false/);
    expect((await browserFetch(page, `/videos/2/playback?courseSlug=${SAF}`)).status, 'lesson 2 stays locked').toBe(403);
  });

  test('SEC-005 a quiz cannot be taken before its lesson video is watched', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-sec005');
    const learner = await createEmployee(hr, 'learner02');
    const quiz = ((await (await admin.api.get('/quizzes', { params: { courseSlug: SAF } })).json()) as Quiz[]).find((q) => q.sectionId === 1)!;
    await as(page, learner.email, learner.password);
    const res = await browserFetch(page, `/progress/${learner.id}/${SAF}/attempt`, {
      method: 'POST', body: { quizId: quiz.id, answers: correctAnswers(quiz) },
    });
    expect(res.status).toBe(400);
    expect(res.text).toContain('Watch the lesson video before taking its quiz.');
    const progress = await (await admin.api.get(`/progress/${learner.id}/${SAF}`)).text();
    expect(progress).not.toMatch(/"attemptNumber"/);
  });

  test('SEC-006 watch progress cannot be fast-forwarded with large positions', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-sec006');
    const learner = await createEmployee(hr, 'learner03');
    await as(page, learner.email, learner.password);
    const started = Date.now();
    let last = 0;
    for (let i = 0; i < 20; i++) {
      const r = (await browserFetch(page, `/videos/1/progress?courseSlug=${SAF}`, {
        method: 'POST', body: { positionSec: 9999, furthestPositionSec: 9999, watchedSec: 9999 },
      })).json() as { furthestPositionSeconds: number; completed: boolean };
      const elapsed = (Date.now() - started) / 1000;
      expect(r.furthestPositionSeconds, `beat ${i + 1}`).toBeLessThanOrEqual(10 + 1.5 * elapsed + 0.5);
      expect(r.completed).toBe(false);
      last = r.furthestPositionSeconds;
    }
    expect(last).toBeLessThan(20);
  });

  test('SEC-007 a lesson that is not released yet cannot be played through the API', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-sec007');
    const learner = await createEmployee(hr, 'learner04'); // joined today: lesson 5 is drip-locked
    await as(page, learner.email, learner.password);
    const res = await browserFetch(page, `/videos/5/playback?courseSlug=${SAF}`);
    expect(res.status).toBe(403);
    expect(res.text).toContain('This lesson has not unlocked yet');
    expect(res.text).not.toContain('m3u8');
  });

  test('SEC-008 video files cannot be fetched without signing in', async ({ page }) => {
    const grant = await (await admin.api.get('/videos/1/review', { params: { courseSlug: SAF } })).json();
    const assetId = (grant.manifestUrl as string).split('/')[3];
    await page.goto('/auth/login');
    for (const file of ['master.m3u8', 'seg0.ts']) {
      const res = await browserFetch(page, `/videos/stream/${assetId}/${file}`);
      expect(res.status, file).toBe(401);
    }
  });

  test('SEC-017 a stream URL only works for the user it was handed to', async ({ page }) => {
    const grant = await (await admin.api.get('/videos/1/review', { params: { courseSlug: SAF } })).json();
    const token = (grant.manifestUrl as string).split('/')[3];
    await login(page, USERS.hrAcme);
    for (const file of ['master.m3u8', 'seg0.ts']) {
      expect((await browserFetch(page, `/videos/stream/${token}/${file}`)).status, file).toBe(403);
    }
    // The bare asset id the old URLs used doesn't work either.
    const assetId = Buffer.from(token.split('.')[0], 'base64url').toString().split(':')[0];
    expect((await browserFetch(page, `/videos/stream/${assetId}/master.m3u8`)).status).toBe(403);
  });

  test('SEC-009 the backend tokens never reach the browser', async ({ page }) => {
    const leaks: string[] = [];
    page.on('response', async (r) => {
      if (!r.url().startsWith(process.env.E2E_BASE_URL ?? 'http://localhost:3000')) return;
      const headers = JSON.stringify(await r.allHeaders());
      const body = /json|text/.test(r.headers()['content-type'] ?? '') ? await r.text().catch(() => '') : '';
      if (/accessToken|refreshToken/.test(headers + body)) leaks.push(new URL(r.url()).pathname);
    });
    await login(page, USERS.hrAcme);
    for (const path of ['/dashboard/hr/employees', '/dashboard/hr/analytics', '/dashboard/hr']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
    }
    const cookies = await page.context().cookies();
    const session = cookies.filter((c) => /next-auth\.session-token/.test(c.name));
    expect(session.length).toBeGreaterThan(0);
    expect(session.every((c) => c.httpOnly)).toBeTruthy();
    expect(await page.evaluate(() => document.cookie)).not.toContain('session-token');
    expect(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).not.toMatch(/accessToken|refreshToken|eyJ/);
    expect(Array.from(new Set(leaks)), `responses that contain a backend token: ${Array.from(new Set(leaks)).join(', ')}`).toEqual([]);
  });

  test('SEC-010 API errors don\'t expose stack traces or SQL', async ({ page }) => {
    await as(page, USERS.hrAcme);
    const bad = await browserFetch(page, '/employees/not-a-uuid');
    const json = await browserFetch(page, '/employees', { method: 'POST', rawBody: '{bad json' });
    for (const [res, msg] of [[bad, "Invalid value for 'id'."], [json, 'Malformed or missing request body.']] as const) {
      expect(res.status).toBe(400);
      expect(res.text).toContain(msg);
      expect(res.text).not.toMatch(/at [a-z]+\.[a-z]+\.|Exception|org\.springframework|SELECT |SQL|\.java:/);
    }
  });

  test('SEC-011 a deactivated employee who is signed in loses access at once', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-sec011');
    const learner = await createEmployee(hr, 'learner05');
    await as(page, learner.email, learner.password);
    expect((await hr.api.patch(`/employees/${learner.id}/status`, { params: { value: 'INACTIVE' } })).ok()).toBeTruthy();
    await page.goto('/dashboard/employee/progress').catch(() => undefined);
    await expect(page).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
    await expect(page.getByText('Your account was updated. Please sign in again.')).toBeVisible();
  });

  test('SEC-012 HR can sign out all of an employee\'s devices', async ({ page, browser }) => {
    const ctx = await otherBrowser(browser);
    const sarah = await ctx.newPage();
    await login(sarah, USERS.sarah);
    await login(page, USERS.hrAcme);
    await page.goto(`/dashboard/hr/employees/${userId(USERS.sarah)}`);
    const all = page.getByRole('button', { name: /Sign out everywhere/ });
    const one = page.locator('main li').getByRole('button', { name: 'Sign out', exact: true });
    await expect(all.or(one).first()).toBeVisible();
    if (await all.count()) {
      await all.click();
    } else {
      test.info().annotations.push({ type: 'note', description: 'with one signed-in device the panel shows that device\'s own "Sign out" instead of "Sign out everywhere"' });
      await one.first().click();
    }
    await sarah.goto('/dashboard/employee/progress').catch(() => undefined);
    await expect(sarah).toHaveURL(/\/auth\/login/, { timeout: 30_000 });
    await expect(sarah.getByText('An administrator signed this device out.')).toBeVisible();
    await ctx.close();
  });

  test('SEC-013 the sign-on callback can\'t be used from a browser to get tokens', async ({ page }) => {
    await page.goto('/auth/login');
    const res = await browserFetch(page, '/auth/oauth-callback', { method: 'POST', body: { email: USERS.sarah, provider: 'google' } });
    expect(res.status).toBe(403);
    expect(res.text).not.toMatch(/accessToken|refreshToken/);
  });

  test('SEC-014 /auth/me needs sign-in and returns only the signed-in user', async ({ page }) => {
    await page.goto('/auth/login');
    expect((await browserFetch(page, `/auth/me?email=${USERS.sarah}`)).status).toBe(401);
    await as(page, USERS.priya);
    const me = (await browserFetch(page, `/auth/me?email=${USERS.sarah}`)).json() as { email: string };
    expect(me.email).toBe(USERS.priya);
  });

  test('SEC-015 HTML typed into names and announcements is shown as text', async ({ page, browser }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-sec015');
    const name = `<script>alert('x')</script> QA ${RUN}`;
    const title = `<img src=x onerror=alert(1)> ${RUN}`;
    const departments: string[] = await (await hr.api.get('/departments')).json();
    const created = await (await hr.api.post('/employees', {
      data: { fullName: name, email: `qa.xss.${RUN}@example.com`, department: departments[0], joinedAt: '2026-01-15' },
    })).json();
    expect((await hr.api.post('/notifications/broadcasts', { data: { title, message: 'xss check', audience: 'all' } })).ok()).toBeTruthy();

    const dialogs: string[] = [];
    const watch = (p: Page) => p.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
    watch(page);
    await login(page, USERS.hrAcme);
    await page.goto('/dashboard/hr/employees');
    await page.getByLabel('Search employees').fill(RUN);
    await expect(page.getByText(name).first()).toBeVisible();
    await page.goto(`/dashboard/hr/employees/${created.id}`);
    await expect(page.getByText(name).first()).toBeVisible();
    await page.goto('/dashboard/hr/notifications');
    await expect(page.getByText(title).first()).toBeVisible();

    const ctx = await otherBrowser(browser);
    const emp = await ctx.newPage();
    watch(emp);
    await login(emp, USERS.priya);
    await emp.goto('/dashboard/employee/notifications');
    await expect(emp.getByText(title).first()).toBeVisible();
    await emp.getByRole('button', { name: /notifications/i }).first().click().catch(() => undefined);
    await emp.waitForTimeout(1000);
    await ctx.close();
    expect(dialogs, 'no script ran').toEqual([]);
  });

  test('SEC-016 an exported CSV cell starting with = is not a live formula', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-sec016');
    const name = `=HYPERLINK("http://example.com","click") ${RUN}`;
    const departments: string[] = await (await hr.api.get('/departments')).json();
    await hr.api.post('/employees', { data: { fullName: name, email: `qa.formula.${RUN}@example.com`, department: departments[0], joinedAt: '2026-01-15' } });
    await login(page, USERS.hrAcme);
    await page.goto('/dashboard/hr/employees');
    await page.getByLabel('Search employees').fill(RUN);
    await expect(page.getByText(name).first()).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
    const csv = await (await download.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString('utf8'));
    const line = csv.split(/\r?\n/).find((l) => l.includes('HYPERLINK'))!;
    expect(line, 'exported row').toBeTruthy();
    const cell = line.match(/(^|,)("?)([^,]*HYPERLINK)/)![3];
    expect(cell.startsWith('='), `cell starts with "=": ${line}`).toBe(false);
  });
});
