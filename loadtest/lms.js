// Load test for LearnIQ: employees browsing their dashboard and watching lessons.
// Users are added step by step until the site gets slow or starts failing; k6 then
// stops on its own, and the number of users at that point is the limit.
//
//   k6 run -e LT_EMAILS=a@x.com,b@x.com -e LT_PASSWORD=... loadtest/lms.js
//
// Settings (all -e NAME=value):
//   BASE_URL     site to test (default https://staging.spaizetrans.com). Production also needs ALLOW_PRODUCTION=yes.
//   LT_EMAILS    comma-separated EMPLOYEE accounts; each signs in once and is shared by many users
//   LT_PASSWORD  their password (the same for all). The workflow makes throwaway ones each run.
//   MAX_USERS    top of the ramp (default 300)
//   SCENARIO     browse | video | mixed (default mixed: 30% of users watch a lesson), or one of
//                signin    MAX_USERS is then sign-ins per minute, not users at once
//                quiz      needs accounts whose lesson videos are already watched
//                progress  the player's progress save every 8 seconds
//                quiz and progress need one account per user: LT_EMAILS >= MAX_USERS
// See README.md in this folder.

import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import exec from 'k6/execution';
import { Counter } from 'k6/metrics';

const BASE = (__ENV.BASE_URL || 'https://staging.spaizetrans.com').replace(/\/$/, '');
const EMAILS = (__ENV.LT_EMAILS || '').split(',').map((s) => s.trim()).filter(Boolean);
const PASSWORD = __ENV.LT_PASSWORD || '';
const MAX_USERS = parseInt(__ENV.MAX_USERS || '300', 10);
const SCENARIO = __ENV.SCENARIO || 'mixed';
const VIDEO_SHARE = SCENARIO === 'video' ? 1 : SCENARIO === 'browse' ? 0 : 0.3;

// Production only on purpose: the workflow sets this after "production" was typed to confirm.
if (/(^|\/\/)(www\.)?spaizetrans\.com/.test(BASE) && __ENV.ALLOW_PRODUCTION !== 'yes') {
  throw new Error('This is the production site. Set ALLOW_PRODUCTION=yes only if you mean it.');
}

const videoBytes = new Counter('video_bytes');
const signedOut = new Counter('signed_out');
const signInFailed = new Counter('signin_failed');
const saved = new Counter('saved');       // quiz attempts or progress saves the site confirmed
const lostSaves = new Counter('lost_saves'); // confirmed earlier, but missing when read back

// Steps of users: ramp up for a minute, then hold for two so the numbers settle.
const steps = [0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1].map((f) => Math.max(1, Math.round(f * MAX_USERS)));
const EXTRA = ['signin', 'quiz', 'progress'].includes(SCENARIO);
const [RAMP, HOLD] = EXTRA ? [30, 60] : [60, 120]; // seconds
const stages = steps.flatMap((target) => [{ duration: `${RAMP}s`, target }, { duration: `${HOLD}s`, target }]);

export const options = {
  scenarios: {
    users: SCENARIO === 'signin'
      ? { executor: 'ramping-arrival-rate', startRate: 0, timeUnit: '1m', stages, preAllocatedVUs: 50, maxVUs: 500, gracefulStop: '30s' }
      : { executor: 'ramping-vus', startVUs: 0, stages, gracefulRampDown: '30s', gracefulStop: '30s' },
  },
  // Crossing any of these stops the test: that's the limit. Each waits a minute first so
  // one slow moment during a ramp doesn't end it.
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '1m' }],
    'http_req_duration{kind:page}': [{ threshold: 'p(95)<4000', abortOnFail: true, delayAbortEval: '1m' }],
    'http_req_duration{kind:api}': [{ threshold: 'p(95)<2000', abortOnFail: true, delayAbortEval: '1m' }],
    // A 6-second segment that takes longer than 6 seconds to arrive means the video stalls.
    'http_req_duration{kind:segment}': [{ threshold: 'p(95)<6000', abortOnFail: true, delayAbortEval: '1m' }],
    'http_req_duration{kind:playback}': ['p(95)<2000'],
    'http_req_duration{kind:signin}': [{ threshold: 'p(95)<4000', abortOnFail: true, delayAbortEval: '1m' }],
    'http_req_duration{kind:save}': [{ threshold: 'p(95)<2000', abortOnFail: true, delayAbortEval: '1m' }],
    signed_out: ['count<1'],
    signin_failed: ['count<1'],
    lost_saves: ['count<1'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
  setupTimeout: '5m',
};

function unwrap(res) {
  const body = res.json();
  return body && typeof body === 'object' && 'data' in body ? body.data : body;
}

/** Signs one account in through NextAuth and returns its cookies and user id. */
function signIn(email) {
  const jar = http.cookieJar();
  jar.clear(BASE);
  const csrf = http.get(`${BASE}/api/auth/csrf`, { tags: { kind: 'auth' } });
  const token = csrf.status === 200 ? csrf.json('csrfToken') : null;
  if (!token) fail(`Couldn't reach ${BASE}/api/auth/csrf (status ${csrf.status}).`);
  const res = http.post(`${BASE}/api/auth/callback/credentials`, {
    csrfToken: token, email, password: PASSWORD, rememberMe: 'true', json: 'true',
    callbackUrl: `${BASE}/dashboard/employee`,
  }, { redirects: 0, tags: { kind: 'signin' } });
  const cookies = jar.cookiesForURL(BASE);
  if (!Object.keys(cookies).some((k) => k.includes('session-token'))) {
    fail(`Sign-in failed for ${email} (status ${res.status}). Check the password, or the account's device limit.`);
  }
  const session = http.get(`${BASE}/api/auth/session`, { tags: { kind: 'auth' } }).json();
  const role = session && session.user && session.user.role;
  if (role !== 'EMPLOYEE') fail(`${email} is ${role || 'not signed in'}; use EMPLOYEE accounts.`);
  return { cookies, userId: session.user.id };
}

/** The first lesson this account may play, or null (locked, or no video uploaded). */
function playableLesson(courses) {
  for (const c of courses) {
    for (const s of c.sections || []) {
      const res = http.get(`${BASE}/api/backend/videos/${s.id}/playback?courseSlug=${encodeURIComponent(c.slug)}`,
        { tags: { kind: 'setup' }, responseCallback: http.expectedStatuses({ min: 200, max: 499 }) });
      if (res.status === 200 && unwrap(res).manifestUrl) return { slug: c.slug, sectionId: s.id };
    }
  }
  return null;
}

export function setup() {
  if (EMAILS.length === 0 || !PASSWORD) fail('Set LT_EMAILS and LT_PASSWORD (see README.md).');
  if (EXTRA) return { accounts: [], target: extraTarget() };
  const accounts = EMAILS.map((email) => {
    const { cookies } = signIn(email);
    const courses = unwrap(http.get(`${BASE}/api/backend/courses`, { tags: { kind: 'setup' } })) || [];
    const lesson = VIDEO_SHARE > 0 ? playableLesson(courses) : null;
    console.log(`${email}: signed in, ${courses.length} series, ${lesson ? `video ${lesson.slug}#${lesson.sectionId}` : 'no playable video'}`);
    return { cookies, slugs: courses.map((c) => c.slug), lesson };
  });
  if (VIDEO_SHARE > 0 && !accounts.some((a) => a.lesson)) {
    console.warn('No account can play a video, so every user only browses.');
  }
  http.cookieJar().clear(BASE);
  return { accounts };
}

function think(min, max) {
  sleep(min + Math.random() * (max - min));
}

function page(path) {
  const res = http.get(`${BASE}${path}`, { tags: { kind: 'page', name: path.replace(/series\/[^/]+$/, 'series/:slug') } });
  if (res.url.includes('/auth/login') || res.url.includes('/session-ended')) signedOut.add(1);
  check(res, { 'page 200': (r) => r.status === 200 });
}

function api(path) {
  const res = http.get(`${BASE}/api/backend${path}`, { tags: { kind: 'api', name: path } });
  check(res, { 'api 200': (r) => r.status === 200 });
  return res;
}

function browse(acct) {
  page('/dashboard/employee');
  api('/notifications/broadcasts');
  think(3, 8);
  page('/dashboard/employee/series');
  think(2, 5);
  if (acct.slugs.length > 0) {
    page(`/dashboard/employee/series/${acct.slugs[Math.floor(Math.random() * acct.slugs.length)]}`);
    think(3, 8);
  }
  page('/dashboard/employee/progress');
  think(3, 8);
}

/** Opens a lesson and streams about a minute of it at real speed. */
function watch(acct) {
  const { slug, sectionId } = acct.lesson;
  page(`/dashboard/employee/series/${slug}`);
  const grant = http.get(`${BASE}/api/backend/videos/${sectionId}/playback?courseSlug=${encodeURIComponent(slug)}`,
    { tags: { kind: 'playback' } });
  if (!check(grant, { 'playback 200': (r) => r.status === 200 })) return;
  const manifestUrl = unwrap(grant).manifestUrl;
  if (!manifestUrl) return;
  const dir = `${BASE}/api/backend${manifestUrl.replace(/[^/]+$/, '')}`;
  const manifest = http.get(`${BASE}/api/backend${manifestUrl}`, { tags: { kind: 'api', name: 'manifest' } });
  if (!check(manifest, { 'manifest 200': (r) => r.status === 200 })) return;

  const lines = manifest.body.split('\n').map((l) => l.trim());
  const segments = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('#EXTINF:')) segments.push({ uri: lines[i + 1], seconds: parseFloat(lines[i].slice(8)) });
  }
  // The player buffers the first two segments straight away, then keeps pace with playback.
  segments.slice(0, 10).forEach((seg, i) => {
    const started = Date.now();
    const res = http.get(dir + seg.uri, { tags: { kind: 'segment', name: 'segment' }, responseType: 'binary' });
    check(res, { 'segment 200': (r) => r.status === 200 || r.status === 206 });
    if (res.body) videoBytes.add(res.body.byteLength);
    if (i >= 1) sleep(Math.max(0, seg.seconds - (Date.now() - started) / 1000));
  });
}

// ---- signin, quiz and progress: one account per user ----

const JSON_HEADERS = { 'Content-Type': 'application/json' };

/** Picks the lesson everyone uses (same company, so the same lessons are open to all). */
function extraTarget() {
  if (SCENARIO !== 'signin' && EMAILS.length < MAX_USERS) fail(`${SCENARIO} needs one account per user: ${EMAILS.length} accounts for ${MAX_USERS} users.`);
  const { userId } = signIn(EMAILS[0]);
  if (SCENARIO === 'signin') return null;
  const courses = unwrap(http.get(`${BASE}/api/backend/courses`, { tags: { kind: 'setup' } })) || [];
  if (SCENARIO === 'progress') {
    const lesson = playableLesson(courses);
    if (!lesson) fail('No account can play a video, so there is no progress to save.');
    console.log(`progress on ${lesson.slug}#${lesson.sectionId}`);
    return lesson;
  }
  for (const c of courses) {
    const quizzes = unwrap(http.get(`${BASE}/api/backend/quizzes?courseSlug=${encodeURIComponent(c.slug)}`, { tags: { kind: 'setup' } })) || [];
    for (const q of quizzes) {
      if (!q.questions || q.questions.length === 0) continue;
      // Submitting is the only sure check that this quiz is open to these accounts.
      const res = submitQuiz(userId, q, { tags: { kind: 'setup' }, responseCallback: http.expectedStatuses({ min: 200, max: 499 }) });
      if (res.status !== 200) continue;
      console.log(`quiz ${c.slug}#${q.sectionId}, ${q.questions.length} questions`);
      return { slug: c.slug, sectionId: q.sectionId };
    }
  }
  fail('No quiz is open to these accounts.');
}

function submitQuiz(userId, quiz, params) {
  const answers = {};
  for (const q of quiz.questions) answers[q.id] = [q.options[Math.floor(Math.random() * q.options.length)].id];
  return http.post(`${BASE}/api/backend/progress/${userId}/${encodeURIComponent(quiz.courseSlug)}/attempt`,
    JSON.stringify({ quizId: quiz.id, answers }), { headers: JSON_HEADERS, ...params });
}

/** One person arriving: sign-in page, sign-in, dashboard. */
function signInOnce() {
  http.cookieJar().clear(BASE);
  // Not page(): landing on the sign-in page there means "signed out".
  const form = http.get(`${BASE}/auth/login`, { tags: { kind: 'page', name: '/auth/login' } });
  check(form, { 'page 200': (r) => r.status === 200 });
  try {
    signIn(EMAILS[exec.scenario.iterationInTest % EMAILS.length]);
  } catch (e) {
    signInFailed.add(1);
    console.error(e.message);
    return;
  }
  page('/dashboard/employee');
}

let me = null; // this user's own sign-in, kept between iterations

/** Signs this user in the first time, and puts their cookies back every time after. */
function ensureSignedIn() {
  if (me) {
    const jar = http.cookieJar();
    for (const [name, values] of Object.entries(me.cookies)) {
      jar.set(BASE, name, values[0], { secure: BASE.startsWith('https'), http_only: true });
    }
    return true;
  }
  try {
    me = signIn(EMAILS[(exec.vu.idInTest - 1) % EMAILS.length]);
    return true;
  } catch (e) {
    signInFailed.add(1);
    console.error(e.message);
    sleep(5);
    return false;
  }
}

/** Opens the lesson and its quiz, answers it, submits, and checks every earlier attempt is still there. */
function takeQuiz({ slug, sectionId }) {
  const course = encodeURIComponent(slug);
  page(`/dashboard/employee/series/${slug}`);
  const before = http.get(`${BASE}/api/backend/progress/${me.userId}/${course}`, { tags: { kind: 'api', name: 'progress' } });
  const res = http.get(`${BASE}/api/backend/quizzes?courseSlug=${course}&sectionId=${sectionId}`, { tags: { kind: 'api', name: 'quiz' } });
  if (!check(before, { 'progress 200': (r) => r.status === 200 }) || !check(res, { 'quiz 200': (r) => r.status === 200 })) return;
  const quiz = unwrap(res);
  const count = (r) => ((unwrap(r).attempts || {})[quiz.id] || []).length;
  const had = count(before);
  if (me.attempts !== undefined && had < me.attempts) lostSaves.add(me.attempts - had);
  think(10, 20);
  const done = submitQuiz(me.userId, quiz, { tags: { kind: 'save', name: 'quiz attempt' } });
  me.attempts = had;
  if (check(done, { 'attempt 200': (r) => r.status === 200 })) {
    saved.add(1);
    me.attempts = had + 1;
    if (count(done) < me.attempts) lostSaves.add(1);
  }
  think(3, 8);
}

/** Watches a lesson as far as progress goes: opens it once, then saves the position every 8 seconds. */
function saveProgress({ slug, sectionId }) {
  const course = encodeURIComponent(slug);
  if (!me.started) {
    page(`/dashboard/employee/series/${slug}`);
    const grant = http.get(`${BASE}/api/backend/videos/${sectionId}/playback?courseSlug=${course}`, { tags: { kind: 'playback' } });
    if (!check(grant, { 'playback 200': (r) => r.status === 200 })) { sleep(5); return; }
    me.started = Date.now();
    me.duration = unwrap(grant).durationSeconds || 0;
    me.furthest = 0;
    think(0, 8); // so users don't all save at the same moment
  }
  const at = Date.now();
  const watched = (at - me.started) / 1000;
  const pos = Math.round(me.duration ? Math.min(watched, me.duration) : watched);
  const res = http.post(`${BASE}/api/backend/videos/${sectionId}/progress?courseSlug=${course}`,
    JSON.stringify({ positionSec: pos, furthestPositionSec: pos, watchedSec: 8 }),
    { headers: JSON_HEADERS, tags: { kind: 'save', name: 'video progress' } });
  if (check(res, { 'save 200': (r) => r.status === 200 })) {
    saved.add(1);
    const furthest = unwrap(res).furthestPositionSeconds;
    if (furthest < me.furthest) lostSaves.add(1); // it must never go back
    me.furthest = furthest;
  }
  sleep(Math.max(0, 8 - (Date.now() - at) / 1000));
}

export default function (data) {
  if (SCENARIO === 'signin') return signInOnce();
  if (EXTRA) {
    if (!ensureSignedIn()) return undefined;
    return SCENARIO === 'quiz' ? takeQuiz(data.target) : saveProgress(data.target);
  }
  const acct = data.accounts[(exec.vu.idInTest - 1) % data.accounts.length];
  // Every iteration: k6 empties each user's cookies between iterations, which signed
  // everyone out from their second round on.
  const jar = http.cookieJar();
  for (const [name, values] of Object.entries(acct.cookies)) {
    jar.set(BASE, name, values[0], { secure: BASE.startsWith('https'), http_only: true });
  }
  if (acct.lesson && Math.random() < VIDEO_SHARE) watch(acct);
  else browse(acct);
  return undefined;
}

/** Sign-ins a minute the ramp was asking for when the test ended. */
function rateAtEnd(ms) {
  let from = 0;
  let t = ms / 1000;
  for (const target of steps) {
    if (t < RAMP) return Math.round(from + (target - from) * (t / RAMP));
    if (t < RAMP + HOLD) return target;
    t -= RAMP + HOLD;
    from = target;
  }
  return from;
}

export function handleSummary(data) {
  const vus = data.metrics.vus ? data.metrics.vus.values.value : 0;
  const peak = data.metrics.vus_max ? data.metrics.vus_max.values.value : 0;
  const stopped = Object.values(data.metrics).some((m) => m.thresholds && Object.values(m.thresholds).some((t) => !t.ok));
  const signin = SCENARIO === 'signin';
  const at = signin ? `${rateAtEnd(data.state.testRunDurationMs)} sign-ins a minute` : `${vus} users online (peak ${peak})`;
  const line = stopped
    ? `\nLIMIT: a threshold was crossed with about ${at}. See which one below.\n`
    : `\nNo threshold crossed: the site held ${MAX_USERS} ${signin ? 'sign-ins a minute' : 'users'}. Raise MAX_USERS to look further.\n`;
  return {
    stdout: line + textSummary(data),
    // Without setup_data: it holds every account's session cookie.
    'loadtest/results/summary.json': JSON.stringify({ ...data, setup_data: undefined }, null, 2),
  };
}

// Minimal text summary (k6's own one isn't available inside handleSummary without a remote import).
function textSummary(data) {
  const out = [];
  for (const [name, m] of Object.entries(data.metrics)) {
    if (!/^(http_req_duration|http_req_failed|http_reqs|iterations|dropped_iterations|video_bytes|signed_out|signin_failed|saved|lost_saves|checks)/.test(name)) continue;
    const v = m.values;
    const shown = m.type === 'trend'
      ? `p95=${Math.round(v['p(95)'])}ms med=${Math.round(v.med)}ms max=${Math.round(v.max)}ms`
      : m.type === 'rate' ? `${(v.rate * 100).toFixed(2)}%` : `${v.count}${v.rate ? ` (${v.rate.toFixed(1)}/s)` : ''}`;
    const failed = m.thresholds && Object.entries(m.thresholds).filter(([, t]) => !t.ok).map(([k]) => k);
    out.push(`  ${name.padEnd(42)} ${shown}${failed && failed.length ? `   CROSSED ${failed.join(', ')}` : ''}`);
  }
  return out.join('\n') + '\n';
}
