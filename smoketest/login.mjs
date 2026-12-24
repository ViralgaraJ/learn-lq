// Login smoke test, run by CI on every push and pull request against the app started fresh in
// the runner (seed data, throwaway database): every role signs in through the real sign-in
// flow, admins through two-factor set-up, and lands on their own dashboard.
//
//   BASE_URL=http://localhost:3000 node smoketest/login.mjs
//
// Settings (environment), with the seed data's accounts as defaults:
//   BASE_URL, LOGIN_PASSWORD, ADMIN_EMAIL, HR_EMAIL, EMPLOYEE_EMAIL
// Exits 1 if any check fails.

import { helpers, runner } from './signin.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const PASSWORD = process.env.LOGIN_PASSWORD || 'password';
const ACCOUNTS = [
  { role: 'ADMIN', email: process.env.ADMIN_EMAIL || 'admin@company.com', home: '/dashboard/admin' },
  { role: 'HR', email: process.env.HR_EMAIL || 'hr@acme.com', home: '/dashboard/hr' },
  { role: 'EMPLOYEE', email: process.env.EMPLOYEE_EMAIL || 'sarah.johnson@acme.com', home: '/dashboard/employee' },
];

const { client, signIn, page, ok, signOut } = helpers(BASE);
const { check, finish } = runner(`Login smoke test: ${BASE}`);
console.log(`Login smoke test: ${BASE}\n`);

const anon = client();
await check('Sign-in page loads', () => page(anon, '/auth/login'));
await check('Status page loads without signing in', () => page(anon, '/status'));
await check('Dashboards send a signed-out visitor to sign in', async () => {
  const res = await anon.req('/dashboard/hr');
  const where = res.headers.get('location') || '';
  if (res.status < 300 || res.status >= 400 || !/signin|auth\/login/.test(where)) throw new Error(`${res.status} ${where}`);
});
await check('A wrong password is refused', async () => {
  const role = await signIn(client(), ACCOUNTS[1].email, `${PASSWORD}-wrong`).catch(() => null);
  if (role) throw new Error('signed in with a wrong password');
});

const signedIn = {};
for (const a of ACCOUNTS) {
  await check(`${a.role} signs in${a.role === 'ADMIN' ? ' (with two-factor set-up)' : ''}`, async () => {
    const c = client();
    const role = await signIn(c, a.email, PASSWORD);
    if (role !== a.role) throw new Error(`role is ${role}`);
    signedIn[a.role] = c;
  });
  await check(`${a.role} dashboard loads`, () => {
    if (!signedIn[a.role]) throw new Error('not signed in');
    return page(signedIn[a.role], a.home);
  });
  await check(`${a.role} API knows who they are`, async () => {
    if (!signedIn[a.role]) throw new Error('not signed in');
    const me = await ok(signedIn[a.role], '/auth/me');
    if (me?.email?.toLowerCase() !== a.email.toLowerCase()) throw new Error(`got ${me?.email}`);
  });
}

await check('Employee is kept out of the admin dashboard', async () => {
  const c = signedIn.EMPLOYEE;
  if (!c) throw new Error('not signed in');
  const res = await c.req('/dashboard/admin');
  const where = res.headers.get('location') || '';
  if (res.status !== 307 && res.status !== 308 && res.status !== 302) throw new Error(`expected a redirect, got ${res.status}`);
  if (!where.includes('/dashboard/employee')) throw new Error(`sent to ${where}`);
});

await check('Sign-out ends the session', () => {
  if (!signedIn.HR) throw new Error('not signed in');
  return signOut(signedIn.HR);
});

await finish();
