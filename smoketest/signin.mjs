// Shared by smoke.mjs (live sites) and login.mjs (CI): a cookie-keeping HTTP client and a
// sign-in that goes through NextAuth the way the browser does, including the admin
// two-factor step. Admin test accounts are new each run, so they always get the set-up
// (ENROLL) challenge: the code is worked out from the secret it hands back, the set-up is
// confirmed, and the second step finishes the sign-in. Needs Node 20+.

import { createHmac } from 'node:crypto';

export function helpers(baseUrl) {
  const BASE = baseUrl.replace(/\/$/, '');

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

  /** One NextAuth credentials call; returns the error code NextAuth sent back, or null on success. */
  async function credentials(c, fields) {
    const { csrfToken } = await (await c.req('/api/auth/csrf')).json();
    const res = await c.req('/api/auth/callback/credentials', {
      method: 'POST',
      form: { csrfToken, rememberMe: 'true', json: 'true', callbackUrl: `${BASE}/dashboard`, ...fields },
    });
    let url = res.headers.get('location') || '';
    if (!url) {
      try { url = (await res.json())?.url || ''; } catch { /* no body */ }
    }
    return url ? new URL(url, BASE).searchParams.get('error') : null;
  }

  /**
   * Signs in and returns the session's role. Throws when sign-in fails; an admin's two-factor
   * set-up or code step is completed on the way.
   */
  async function signIn(c, email, password) {
    let error = await credentials(c, { email, password });
    if (error?.startsWith('MFA_CHALLENGE:')) {
      const challenge = JSON.parse(error.slice('MFA_CHALLENGE:'.length));
      if (challenge.mode === 'ENROLL') {
        if (!challenge.secret) throw new Error('two-factor set-up challenge came without a secret');
        const res = await c.api('/auth/mfa/enroll/confirm', { method: 'POST', json: { mfaToken: challenge.mfaToken, code: totp(challenge.secret) } });
        if (!res.ok) throw new Error(`two-factor set-up refused: ${res.status} ${(await res.text()).slice(0, 200)}`);
        error = await credentials(c, { mfaToken: challenge.mfaToken });
      } else {
        throw new Error('admin already has two-factor set up; the test needs a fresh admin account');
      }
    }
    if (error) throw new Error(`sign-in refused: ${error.slice(0, 200)}`);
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

  async function signOut(c) {
    const { csrfToken } = await (await c.req('/api/auth/csrf')).json();
    await c.req('/api/auth/signout', { method: 'POST', form: { csrfToken, json: 'true' } });
    const res = await c.api('/auth/me');
    if (res.status === 200) throw new Error('still signed in');
  }

  return { BASE, client, data, signIn, page, ok, signOut };
}

/** RFC 6238 code (SHA-1, 6 digits, 30 s), as the backend and authenticator apps compute it. */
export function totp(secretBase32, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secretBase32.replace(/=+$/, '').toUpperCase()) {
    const v = alphabet.indexOf(ch);
    if (v < 0) throw new Error('secret is not base32');
    bits += v.toString(2).padStart(5, '0');
  }
  const key = Buffer.alloc(Math.floor(bits.length / 8));
  for (let i = 0; i < key.length; i++) key[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}

/** Collects check results, prints them, and writes the GitHub step summary. */
export function runner(title) {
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
  async function finish() {
    const failed = results.filter((r) => r.status === 'fail');
    const passed = results.filter((r) => r.status === 'pass').length;
    const skipped = results.filter((r) => r.status === 'skip').length;
    console.log(`\n${passed} passed, ${failed.length} failed${skipped ? `, ${skipped} skipped` : ''} (${results.length} checks)`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const { appendFileSync } = await import('node:fs');
      const icon = { pass: '✅', fail: '❌', skip: '⏭️' };
      const rows = results.map((r) => `| ${icon[r.status]} | ${r.name} | ${r.ms} ms | ${(r.error || '').replace(/\|/g, '\\|').slice(0, 200)} |`);
      appendFileSync(process.env.GITHUB_STEP_SUMMARY,
        `## ${title}\n\n**${passed} passed, ${failed.length} failed${skipped ? `, ${skipped} skipped` : ''}**\n\n| | Check | Time | Error |\n|---|---|---|---|\n${rows.join('\n')}\n`);
    }
    process.exit(failed.length ? 1 : 0);
  }
  return { check, finish };
}
