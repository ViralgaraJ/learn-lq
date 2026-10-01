import { expect, type Browser, type BrowserContext } from '@playwright/test';

import { anonymous, type Session } from './api';
import { latestLink, tokenOf } from './stack';

/** A run-unique suffix so test-created accounts never collide between runs. */
export const RUN = Date.now().toString(36);

export interface NewEmployee { id: string; email: string; password: string; name: string }

/**
 * HR creates an employee (status Invited). With `activate`, the invite link from the
 * backend log is accepted, which sets the password and makes the account active.
 */
export async function createEmployee(hr: Session, label: string, activate = true): Promise<NewEmployee> {
  const email = `qa.${label}.${RUN}@example.com`;
  const name = `QA ${label} ${RUN}`;
  const departments: string[] = await (await hr.api.get('/departments')).json();
  const res = await hr.api.post('/employees', {
    data: { fullName: name, email, department: departments[0], joinedAt: new Date().toISOString().slice(0, 10) },
  });
  expect(res.ok(), `create ${email}: ${res.status()} ${await res.text()}`).toBeTruthy();
  const id = (await res.json()).id as string;
  const password = `QaPass#${RUN}`;
  if (activate) {
    const anon = await anonymous();
    const accept = await anon.post('/auth/invite/accept', { data: { token: tokenOf(latestLink(email, 'accept-invite')), password } });
    expect(accept.ok(), `accept invite for ${email}: ${accept.status()}`).toBeTruthy();
  }
  return { id, email, password, name };
}

export interface DevicePolicy {
  employeeMaxDevices: number;
  hrMaxDevices: number;
  adminMaxDevices: number;
  limitMode: 'SIGN_OUT_OLDEST' | 'BLOCK_NEW';
  lifetimeHours: number;
}

/** Changes the platform device policy and returns a function that puts the old one back. */
export async function withDevicePolicy(admin: Session, change: Partial<DevicePolicy>): Promise<() => Promise<void>> {
  const before: DevicePolicy = await (await admin.api.get('/sessions/policy')).json();
  const res = await admin.api.put('/sessions/policy', { data: { ...before, ...change } });
  expect(res.ok(), `set device policy: ${res.status()} ${await res.text()}`).toBeTruthy();
  return async () => { await admin.api.put('/sessions/policy', { data: before }); };
}

/** A second, separate browser (its own cookies), like another device. */
export function otherBrowser(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({ baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000' });
}

/**
 * "Closes and reopens the browser": a new context that keeps only the cookies a browser
 * keeps across a restart (those with an expiry), dropping session-only cookies.
 */
export async function reopenBrowser(browser: Browser, context: BrowserContext): Promise<BrowserContext> {
  const state = await context.storageState();
  await context.close();
  return browser.newContext({
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    storageState: { ...state, cookies: state.cookies.filter((c) => c.expires > 0) },
  });
}
