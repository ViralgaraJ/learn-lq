import { expect, test } from '@playwright/test';

import { apiLogin, USERS, type Session } from '../support/api';
import { login } from '../support/auth';
import { browserFetch } from '../support/browser';
import { createEmployee, RUN } from '../support/staff';

/**
 * HR Activity: every change HR makes is logged for admins (who, what, before → after,
 * when, from where). Admins' own changes and failed changes are not logged.
 */

interface Entry {
  action: string;
  summary: string;
  actor: { name: string; email: string };
  target?: { id?: string; label?: string } | null;
  changes: { field: string; from?: string | null; to?: string | null }[];
}

const entriesFor = async (admin: Session, targetId: string): Promise<Entry[]> =>
  (await (await admin.api.get(`/audit/hr?targetId=${targetId}&size=50`)).json()).items;

test.describe.configure({ mode: 'serial' });

test.describe('HR Activity', () => {
  let admin: Session;
  let hr: Session;
  let employeeId: string;
  let employeeName: string;

  test.beforeAll(async () => {
    admin = await apiLogin(USERS.admin);
    hr = await apiLogin(USERS.hrAcme);
  });

  test.afterAll(async () => {
    if (employeeId) await admin.api.delete(`/employees/${employeeId}`);
    await admin.api.dispose();
    await hr.api.dispose();
  });

  test('ACT-01 HR adding and editing an employee is logged with the changed fields; failures and admins are not', async () => {
    const e = await createEmployee(hr, 'activity', false);
    employeeId = e.id;
    employeeName = e.name;

    const departments: string[] = await (await hr.api.get('/departments')).json();
    const other = departments.find((d) => d !== departments[0]) ?? departments[0];
    expect((await hr.api.patch(`/employees/${e.id}`, { data: { department: other } })).ok()).toBeTruthy();
    // A refused change leaves no entry.
    expect((await hr.api.patch(`/employees/${e.id}`, { data: { department: `No such team ${RUN}` } })).status()).toBe(400);
    // An admin's change isn't HR activity.
    expect((await admin.api.patch(`/employees/${e.id}`, { data: { fullName: `${e.name} Admin` } })).ok()).toBeTruthy();

    const entries = await entriesFor(admin, e.id);
    expect(entries.map((x) => x.action)).toEqual(['EMPLOYEE_UPDATED', 'EMPLOYEE_CREATED']);
    const [edited, created] = entries;
    expect(created.actor.email).toBe(USERS.hrAcme);
    expect(created.changes).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'Email', to: e.email })]));
    if (other !== departments[0]) {
      expect(edited.changes).toEqual([{ field: 'Department', from: departments[0], to: other }]);
    }
  });

  test('ACT-02 HR cannot read the log', async () => {
    expect((await hr.api.get('/audit/hr')).status()).toBe(403);
    expect((await hr.api.get('/audit/hr/summary')).status()).toBe(403);
  });

  test('ACT-03 an admin sees the entries, opens the before/after, filters by employee, and exports CSV', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto('/dashboard/admin/hr-activity');
    await expect(page.getByRole('heading', { name: 'HR Activity' })).toBeVisible();

    await page.getByRole('textbox', { name: 'Search HR activity' }).fill(employeeName);
    const created = page.getByRole('button', { name: new RegExp(`added ${employeeName}`, 'i') });
    await expect(created).toBeVisible();
    await created.click();
    await expect(page.getByRole('cell', { name: 'Email' })).toBeVisible();
    await expect(page.getByText('HR person', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'All changes to this employee' }).click();
    await expect(page.getByText(new RegExp(`Only: ${employeeName}`))).toBeVisible();
    await expect(page.getByRole('button', { name: /edited|added/i })).toHaveCount(2);

    const csv = await browserFetch(page, `/audit/hr/export?targetId=${employeeId}`);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-disposition']).toMatch(/attachment; filename="hr-activity-.*\.csv"/);
    expect(csv.text).toContain('Added an employee');
    expect(csv.text).toContain(USERS.hrAcme);
  });
});
