import { expect, test } from '@playwright/test';

import { apiLogin, USERS, type Session } from '../support/api';
import { login } from '../support/auth';
import { RUN } from '../support/staff';
import { sql } from '../support/stack';

/**
 * Employee seats: HR may have as many active and invited employees as the company's
 * limit (base + packages). Every way of adding one is checked; admins aren't limited.
 * HR asks for a package; an admin approves it and the limit goes up.
 */

interface Usage { companyId: string; companyName: string; limit: number; used: number; remaining: number; extraSeats: number }

test.describe.configure({ mode: 'serial' });

test.describe('Employee seats', () => {
  let admin: Session;
  let hr: Session;
  let acme: Usage;
  let department: string;
  const created: string[] = [];
  const today = new Date().toISOString().slice(0, 10);

  const setBase = async (limit: number | null) => {
    const res = await admin.api.put(`/seats/companies/${acme.companyId}/limit`, { data: { limit } });
    expect(res.ok(), `set limit ${limit}: ${res.status()}`).toBeTruthy();
    return (await res.json()).usage as Usage;
  };
  const usage = async (): Promise<Usage> => (await (await hr.api.get('/seats/mine')).json()).usage;
  const add = (who: Session, label: string) => who.api.post('/employees', {
    data: { fullName: `QA seat ${label} ${RUN}`, email: `qa.seat.${label}.${RUN}@example.com`, department, joinedAt: today, companyId: acme.companyId },
  });

  test.beforeAll(async () => {
    sql('DELETE FROM company_seat_grants; DELETE FROM seat_requests;');
    admin = await apiLogin(USERS.admin);
    hr = await apiLogin(USERS.hrAcme);
    acme = (await usage());
    department = ((await (await hr.api.get('/departments')).json()) as string[])[0];
  });

  test.afterAll(async () => {
    for (const id of created) await admin.api.delete(`/employees/${id}`);
    await setBase(null);
    sql("DELETE FROM company_seat_grants; DELETE FROM seat_requests; DELETE FROM email_outbox WHERE kind IN ('seat request', 'seat decision');");
    await admin.api.dispose();
    await hr.api.dispose();
  });

  test('SEAT-01 at the limit HR is refused with a clear message; an admin is not', async () => {
    await setBase(acme.used);
    const refused = await add(hr, 'hr1');
    expect(refused.status()).toBe(409);
    const body = await refused.json();
    expect(body.code).toBe('SEAT_LIMIT_REACHED');
    expect(body.message).toContain('Request more seats to add an employee');

    const byAdmin = await add(admin, 'admin1');
    expect(byAdmin.status()).toBe(201);
    created.push((await byAdmin.json()).id);
  });

  test('SEAT-02 the HR page shows the full card, disables adding, and HR requests a package', async ({ page }) => {
    await login(page, USERS.hrAcme);
    await page.goto('/dashboard/hr/employees');
    const card = page.getByLabel('Employee seats');
    await expect(card).toContainText('No seats left');
    await expect(page.getByRole('button', { name: 'Add employee' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Import CSV' })).toBeDisabled();

    await card.getByRole('button', { name: 'Request more seats' }).click();
    const dialog = page.getByRole('dialog', { name: 'Request more seats' });
    await dialog.getByRole('radio', { name: /Growth/ }).click();
    await dialog.getByRole('textbox').fill(`PO ${RUN}`);
    await dialog.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText(/Request for the Growth package \(\+50 employees\) sent/)).toBeVisible();
    await expect(card).toContainText('Growth (+50) requested');

    // One open request per company.
    const packages: { id: string }[] = (await (await hr.api.get('/seats/mine')).json()).packages;
    expect((await hr.api.post('/seats/requests', { data: { packageId: packages[0].id } })).status()).toBe(409);
  });

  test('SEAT-03 an admin approves it; the limit grows and HR can add again', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto('/dashboard/admin/seats');
    await expect(page.locator('aside a[href="/dashboard/admin/seats"]').first()).toContainText('1');
    const request = page.getByRole('listitem').filter({ hasText: `PO ${RUN}` });
    await expect(request).toContainText('Growth (+50 employees)');
    await request.getByRole('button', { name: /Approve & add seats/ }).click();
    await expect(page.getByText(/now has 50 more seats/)).toBeVisible();
    expect(sql("SELECT count(*) FROM email_outbox WHERE kind = 'seat decision';")).toBe('1');

    const after = await usage();
    expect(after.extraSeats).toBe(50);
    const ok = await add(hr, 'hr2');
    expect(ok.status()).toBe(201);
    created.push((await ok.json()).id);
  });

  test('SEAT-04 an import that needs more seats than are left imports no one', async () => {
    sql('DELETE FROM company_seat_grants;'); // keep the numbers simple: base only
    const u = await usage();
    await setBase(u.used + 1); // one seat left
    const csv = ['fullName,email,department', ...[1, 2, 3].map((n) => `QA imp ${n} ${RUN},qa.imp${n}.${RUN}@example.com,${department}`)].join('\n');
    const res = await hr.api.post('/employees/import', { multipart: { file: { name: 'three.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } } });
    expect(res.status()).toBe(409);
    expect((await res.json()).message).toContain('you need 3 seats, but your company has only 1 left');
    expect((await usage()).used).toBe(u.used);
  });

  test('SEAT-05 deactivating keeps the seat; re-activating at the limit is allowed', async () => {
    const id = created[created.length - 1];
    const before = await usage();
    expect((await hr.api.patch(`/employees/${id}/status?value=INACTIVE`)).ok()).toBeTruthy();
    const u = await usage();
    expect(u.used).toBe(before.used);
    expect(u.extraSeats).toBe(0);
    await setBase(u.used); // full
    const res = await hr.api.patch(`/employees/${id}/status?value=ACTIVE`);
    expect(res.ok()).toBeTruthy();
    expect((await usage()).used).toBe(u.used);
  });

  test('SEAT-06 HR cannot manage seats; employees cannot see them', async () => {
    expect((await hr.api.get('/seats')).status()).toBe(403);
    expect((await hr.api.put(`/seats/companies/${acme.companyId}/limit`, { data: { limit: 9999 } })).status()).toBe(403);
    const sarah = await apiLogin(USERS.sarah);
    expect((await sarah.api.get('/seats/mine')).status()).toBe(403);
    await sarah.api.dispose();
  });
});
