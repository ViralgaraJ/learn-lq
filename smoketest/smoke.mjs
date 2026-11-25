// Smoke test for LearnIQ: the ~25 things that must work after a deploy, checked against the
// live site the way a browser uses it (NextAuth sign-in, then /api/backend/*). Ends with a
// real email: a password reset to the employee's address, which must show as SENT.
//
//   node smoketest/smoke.mjs
//
// Settings (environment):
//   BASE_URL          site to test, e.g. https://spaizetrans.com
//   SMOKE_PASSWORD    password of the three smoke accounts (the workflow makes them each run)
//   SMOKE_EMPLOYEE    the employee's email; it receives the test email
//   EXPECT_MAIL_MODE  LIVE (production) or SANDBOX (staging); the email check follows it
// Exits 1 if any check fails. Needs Node 20+.

const BASE = (process.env.BASE_URL || '').replace(/\/$/, '');
const PASSWORD = process.env.SMOKE_PASSWORD || '';
const EMPLOYEE = process.env.SMOKE_EMPLOYEE || '';
const EXPECT_MODE = (process.env.EXPECT_MAIL_MODE || 'LIVE').toUpperCase();
const ADMIN = 'smoke-admin@smoketest.invalid';
const HR = 'smoke-hr@smoketest.invalid';
const EMAIL_WAIT_MS = 3 * 60 * 1000;

if (!BASE || !PASSWORD || !EMPLOYEE) {
  console.error('Set BASE_URL, SMOKE_PASSWORD and SMOKE_EMPLOYEE.');
  process.exit(2);
}

// ── Tiny cookie-keeping HTTP client ─────────────────────────────────────────

function client() {
  const jar = new Map();
  async function req(path, { method = 'GET', body, form, json } = {}) {
    const headers = { 'user-agent': 'LearnIQ smoke test' };
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    let payload;
    if (form) { headers['content-type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(form).toString(); }
    if (json !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(json); }
    const res = await fetch(BASE + path, { method, headers, body: payload ?? body, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i).trim(); const value = pair.slice(i + 1).trim();
      if (value === '' || /max-age=0/i.test(c)) jar.delete(name); else jar.set(name, value);
    }
    return res;
  }
  const api = (path, opts) => req(`/api/backend${path}`, opts);
  return { req, api, jar };
}

async function data(res) {
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { return text; }
  return body && typeof body === 'object' && !Array.isArray(body) && 'data' in body ? body.data : body;
}

async function signIn(c, email, password = PASSWORD) {
  const { csrfToken } = await (await c.req('/api/auth/csrf')).json();
  await c.req('/api/auth/callback/credentials', {
    method: 'POST',
    form: { csrfToken, email, password, rememberMe: 'true', json: 'true', callbackUrl: `${BASE}/dashboard` },
  });
  if (![...c.jar.keys()].some((k) => k.includes('session-token'))) throw new Error('no session cookie after sign-in');
  const session = await (await c.req('/api/auth/session')).json();
  return session?.user?.role;
}

const SIGNED_OUT = /\/(auth\/login|auth\/session-ended|api\/auth\/signin)/;

/**
 * A page that must render for this user. Redirects inside the app are followed (the
 * employee dashboard opens the series they're on); landing on login or session-ended fails.
 */
async function page(c, path) {
  let current = path;
  for (let hop = 0; hop < 5; hop++) {
    const res = await c.req(current);
    if (res.status === 200) return hop ? `→ ${current}` : undefined;
    const where = res.headers.get('location') || '';
    if (res.status < 300 || res.status >= 400 || !where) throw new Error(`${res.status} on ${current}`);
    const next = new URL(where, BASE);
    if (next.origin !== new URL(BASE).origin || SIGNED_OUT.test(next.pathname)) {
      throw new Error(`${res.status} → ${where}`);
    }
    current = next.pathname + next.search;
  }
  throw new Error(`too many redirects from ${path}`);
}

async function ok(c, path, opts) {
  const res = await c.api(path, opts);
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
  return data(res);
}

// ── Runner ──────────────────────────────────────────────────────────────────

const results = [];
async function check(name, fn) {
  const started = Date.now();
  try {
    const note = await fn();
    results.push({ name, status: note === 'skip' ? 'skip' : 'pass', ms: Date.now() - started });
    console.log(`${note === 'skip' ? '–' : '✓'} ${name}${typeof note === 'string' && note !== 'skip' ? `  (${note})` : ''}`);
  } catch (err) {
    results.push({ name, status: 'fail', ms: Date.now() - started, error: err.message });
    console.log(`✗ ${name}\n    ${err.message}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Checks ──────────────────────────────────────────────────────────────────

const anon = client();
const emp = client();
const hr = client();
const admin = client();
let me = null;
let courses = [];

console.log(`Smoke test: ${BASE}\n`);

// Public
await check('Login page loads', () => page(anon, '/auth/login'));
await check('Forgot-password page loads', () => page(anon, '/auth/forgot-password'));
await check('API answers (registration status)', async () => {
  const body = await ok(anon, '/auth/registration-status');
  if (typeof body?.selfRegistrationEnabled !== 'boolean') throw new Error(`unexpected body ${JSON.stringify(body)}`);
});
await check('API refuses a signed-out request', async () => {
  const res = await anon.api('/courses');
  if (res.status !== 401 && res.status !== 403) throw new Error(`expected 401/403, got ${res.status}`);
});
await check('Wrong password is rejected', async () => {
  const c = client();
  const role = await signIn(c, ADMIN, `${PASSWORD}-wrong`).catch(() => null);
  if (role) throw new Error('signed in with a wrong password');
});

// Employee
await check('Employee signs in', async () => {
  const role = await signIn(emp, EMPLOYEE);
  if (role !== 'EMPLOYEE') throw new Error(`role is ${role}`);
});
await check('Employee dashboard loads', () => page(emp, '/dashboard/employee'));
await check('Employee profile (/auth/me)', async () => {
  me = await ok(emp, '/auth/me');
  if (me?.email?.toLowerCase() !== EMPLOYEE.toLowerCase()) throw new Error(`got ${me?.email}`);
});
await check('Employee sees the series list', async () => {
  courses = await ok(emp, '/courses');
  if (!Array.isArray(courses) || courses.length === 0) throw new Error('no series');
  return `${courses.length} series`;
});
await check('Series page loads', () => page(emp, `/dashboard/employee/series/${courses[0]?.slug}`));
await check('Progress loads', async () => {
  await ok(emp, `/progress/${me.id}/${encodeURIComponent(courses[0].slug)}`);
  await page(emp, '/dashboard/employee/progress');
});
await check('A lesson video plays (manifest + first segment)', async () => {
  for (const course of courses) {
    for (const s of course.sections || []) {
      const res = await emp.api(`/videos/${s.id}/playback?courseSlug=${encodeURIComponent(course.slug)}`);
      if (res.status !== 200) continue;
      const { manifestUrl } = (await data(res)) || {};
      if (!manifestUrl) continue;
      const manifest = await ok(emp, manifestUrl);
      const seg = String(manifest).split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
      if (!seg) throw new Error('manifest has no segments');
      const dir = manifestUrl.replace(/[^/]+$/, '');
      const segRes = await emp.api(dir + seg);
      if (segRes.status !== 200 && segRes.status !== 206) throw new Error(`segment ${segRes.status}`);
      const bytes = (await segRes.arrayBuffer()).byteLength;
      return `${course.slug}, ${Math.round(bytes / 1024)} KB segment`;
    }
  }
  throw new Error('no lesson with a playable video');
});
await check('Announcements load', () => ok(emp, '/notifications/broadcasts'));
await check('Presenters load', () => ok(emp, '/presenters'));
await check('Employee is kept out of admin APIs', async () => {
  const res = await emp.api('/companies');
  if (res.status !== 403) throw new Error(`expected 403, got ${res.status}`);
});

// HR
await check('HR signs in and dashboard loads', async () => {
  const role = await signIn(hr, HR);
  if (role !== 'HR') throw new Error(`role is ${role}`);
  await page(hr, '/dashboard/hr');
});
await check('HR sees their employees', async () => {
  const body = await ok(hr, '/employees');
  if (!JSON.stringify(body).toLowerCase().includes(EMPLOYEE.toLowerCase())) throw new Error('smoke employee not listed');
});
await check('HR analytics load', () => ok(hr, '/analytics/org'));

// Admin
await check('Admin signs in and dashboard loads', async () => {
  const role = await signIn(admin, ADMIN);
  if (role !== 'ADMIN') throw new Error(`role is ${role}`);
  await page(admin, '/dashboard/admin');
});
await check('Admin sees companies', () => ok(admin, '/companies'));
await check('Admin course overview loads', () => ok(admin, '/courses/admin/overview'));

let mailMode = null;
await check(`Email is on and in ${EXPECT_MODE} mode`, async () => {
  const o = await ok(admin, '/email-settings/overview');
  mailMode = o.mailMode;
  if (!o.deliveryEnabled || o.mailMode === 'OFF') throw new Error('email delivery is OFF (MAIL_ENABLED / MAIL_HOST)');
  if (o.mailMode !== EXPECT_MODE) throw new Error(`mail mode is ${o.mailMode}, expected ${EXPECT_MODE}`);
  return `${o.mailMode}, ${o.sentToday ?? 0} sent today`;
});

await check('A real email is delivered (password reset → SENT)', async () => {
  if (mailMode === 'SANDBOX') {
    const o = await ok(admin, '/email-settings/overview');
    const allow = (o.sandboxAllowList || []).map((s) => s.toLowerCase());
    const addr = EMPLOYEE.toLowerCase();
    if (!allow.includes(addr) && !allow.includes(addr.slice(addr.lastIndexOf('@')))) return 'skip';
  }
  const since = Date.now() - 5_000;
  const res = await anon.api('/auth/password/reset-request', { method: 'POST', json: { email: EMPLOYEE } });
  if (res.status !== 204 && res.status !== 200) throw new Error(`reset request ${res.status}`);
  const deadline = Date.now() + EMAIL_WAIT_MS;
  let last = 'not queued';
  while (Date.now() < deadline) {
    const pageBody = await ok(admin, `/email-settings/outbox?q=${encodeURIComponent(EMPLOYEE)}&size=5`);
    const row = (pageBody.items || []).find((r) => r.recipient?.toLowerCase() === EMPLOYEE.toLowerCase()
      && new Date(r.createdAt).getTime() >= since);
    if (row) {
      last = row.status;
      if (row.status === 'SENT') return `sent to ${EMPLOYEE} — check that inbox`;
      if (row.status === 'FAILED' || row.status === 'SUPPRESSED') {
        throw new Error(`${row.status}: ${row.lastError || row.suppressReason || 'no reason given'}`);
      }
      if (row.attempts > 0 && row.lastError) last = `${row.status} (retrying: ${row.lastError})`;
    }
    await sleep(5_000);
  }
  throw new Error(`not sent within ${EMAIL_WAIT_MS / 60000} min; last status ${last}`);
});

await check('Sign-out ends the session', async () => {
  const { csrfToken } = await (await emp.req('/api/auth/csrf')).json();
  await emp.req('/api/auth/signout', { method: 'POST', form: { csrfToken, json: 'true' } });
  const res = await emp.api('/auth/me');
  if (res.status === 200) throw new Error('still signed in');
});

// ── Summary ─────────────────────────────────────────────────────────────────

const failed = results.filter((r) => r.status === 'fail');
const passed = results.filter((r) => r.status === 'pass').length;
const skipped = results.filter((r) => r.status === 'skip').length;
console.log(`\n${passed} passed, ${failed.length} failed${skipped ? `, ${skipped} skipped` : ''} (${results.length} checks)`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs');
  const icon = { pass: '✅', fail: '❌', skip: '⏭️' };
  const rows = results.map((r) => `| ${icon[r.status]} | ${r.name} | ${r.ms} ms | ${(r.error || '').replace(/\|/g, '\\|').slice(0, 200)} |`);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `## Smoke test: ${BASE}\n\n**${passed} passed, ${failed.length} failed${skipped ? `, ${skipped} skipped` : ''}**\n\n| | Check | Time | Error |\n|---|---|---|---|\n${rows.join('\n')}\n`);
}
process.exit(failed.length ? 1 : 0);
