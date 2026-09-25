import { expect, test } from '@playwright/test';

import { anonymous, apiLogin, correctAnswers, USERS, wrongAnswers, type Quiz, type Session } from '../support/api';

/**
 * Employee API security: what an employee (or someone not signed in) must never be able
 * to do, whatever the browser sends. These talk to the backend directly, the way an
 * attacker with a valid employee token would.
 */
test.describe('Employee API security', () => {
  let admin: Session;
  let ravindu: Session; // Acme; has finished course 1
  let lisa: Session; // Globex; hasn't started the AI course
  let sarahId: string;
  let aiQuiz: Quiz; // "AI at Work": lesson 1 of the AI course

  test.beforeAll(async () => {
    admin = await apiLogin(USERS.admin);
    ravindu = await apiLogin(USERS.ravindu);
    lisa = await apiLogin(USERS.lisa);
    const users = await (await admin.api.get('/users')).json();
    sarahId = users.find((u: { email: string }) => u.email === USERS.sarah).id;
    const quizzes: Quiz[] = await (await admin.api.get('/quizzes', { params: { courseSlug: 'ai-business-grooming' } })).json();
    aiQuiz = quizzes[0];
  });

  test('SEC-00 sign-in tokens cannot be had for someone else\'s email without a password', async () => {
    // The single sign-on callback trusts the email it is given, so only the frontend
    // server (holding INTERNAL_API_KEY) may call it.
    const anon = await anonymous();
    for (const headers of [{}, { 'X-Internal-Key': 'guess' }] as Record<string, string>[]) {
      const res = await anon.post('/auth/oauth-callback', {
        headers, data: { email: USERS.admin, name: 'x', provider: 'google', providerAccountId: '1' },
      });
      expect(res.status(), 'oauth-callback from outside the frontend server').toBe(403);
      expect(await res.text()).not.toContain('accessToken');
    }
  });

  test('SEC-01 nobody can look up a user by email without signing in', async () => {
    const anon = await anonymous();
    const res = await anon.get('/auth/me', { params: { email: USERS.sarah } });
    expect(res.status(), 'anonymous /auth/me must be refused').toBeGreaterThanOrEqual(400);
    expect(await res.text()).not.toContain(USERS.sarah);
  });

  test('SEC-02 course, lesson and quiz content needs a signed-in user', async () => {
    const anon = await anonymous();
    for (const path of ['/courses', '/courses/self-awareness-foundation', '/quizzes', '/presenters']) {
      expect((await anon.get(path)).status(), `anonymous GET ${path}`).toBe(401);
    }
  });

  test('SEC-03 an employee cannot read or change another employee\'s progress', async () => {
    const read = await ravindu.api.get(`/progress/${sarahId}/self-awareness-foundation`);
    expect(read.status()).toBe(403);
    const write = await ravindu.api.post(`/progress/${sarahId}/ai-business-grooming/attempt`, {
      data: { quizId: aiQuiz.id, answers: correctAnswers(aiQuiz) },
    });
    expect(write.status()).toBe(403);
    expect((await ravindu.api.get(`/schedules/${sarahId}`)).status()).toBe(403);
  });

  test('SEC-04 quiz answers are never sent to employees', async () => {
    const quizzes: Quiz[] = await (await ravindu.api.get('/quizzes', { params: { courseSlug: 'ai-business-grooming' } })).json();
    const options = quizzes.flatMap((q) => q.questions.flatMap((qq) => qq.options));
    expect(options.length).toBeGreaterThan(0);
    expect(options.some((o) => o.correct === true), 'an option is marked correct').toBe(false);
    const single: Quiz = await (await ravindu.api.get(`/quizzes/${aiQuiz.id}`)).json();
    expect(single.questions.flatMap((q) => q.options).some((o) => o.correct === true)).toBe(false);
  });

  test('SEC-05 a quiz cannot be passed by claiming a score', async () => {
    const res = await lisa.api.post(`/progress/${lisa.userId}/ai-business-grooming/attempt`, {
      data: { quizId: aiQuiz.id, scorePct: 100, passed: true },
    });
    if (res.ok()) {
      const body = await res.json();
      expect(body.quizPassed[aiQuiz.id] ?? false, 'claimed pass was accepted').toBe(false);
    } else {
      expect(res.status()).toBeGreaterThanOrEqual(400);
    }
  });

  test('SEC-06 a lesson video cannot be marked watched without watching it', async () => {
    const res = await lisa.api.post(`/progress/${lisa.userId}/ai-business-grooming/video`, { data: { sectionId: 1 } });
    expect(res.status(), 'the "mark complete" shortcut must be refused for employees').toBe(403);
    const progress = await (await lisa.api.get(`/progress/${lisa.userId}/ai-business-grooming`)).json();
    expect(progress.videoCompleted['1'] ?? false).toBe(false);
  });

  test('SEC-07 a quiz cannot be taken before its lesson video is watched', async () => {
    const res = await lisa.api.post(`/progress/${lisa.userId}/ai-business-grooming/attempt`, {
      data: { quizId: aiQuiz.id, answers: correctAnswers(aiQuiz) },
    });
    expect(res.status(), 'quiz accepted for an unwatched lesson').toBeGreaterThanOrEqual(400);
  });

  test('SEC-08 wrong answers are graded as a fail by the server', async () => {
    // Uses a lesson Ravindu has finished (course 1, lesson 1), so the quiz is open to him.
    const quizzes: Quiz[] = await (await admin.api.get('/quizzes', { params: { courseSlug: 'self-awareness-foundation' } })).json();
    const quiz = quizzes.find((q) => q.sectionId === 1)!;
    const res = await ravindu.api.post(`/progress/${ravindu.userId}/self-awareness-foundation/attempt`, {
      data: { quizId: quiz.id, answers: wrongAnswers(quiz), scorePct: 100, passed: true },
    });
    expect(res.ok()).toBe(true);
    const attempts = (await res.json()).attempts[quiz.id];
    const last = attempts[attempts.length - 1];
    expect(last.passed).toBe(false);
    expect(Number(last.scorePct)).toBe(0);
  });

  test('SEC-09 a lesson that is not released yet cannot be played', async () => {
    // Lesson 6 of the AI course is weeks away for a new schedule: move Ravindu's start to today.
    const hr = await apiLogin(USERS.hrAcme);
    const today = new Date().toISOString().slice(0, 10);
    const schedule = await (await hr.api.get(`/schedules/${ravindu.userId}`)).json();
    await hr.api.put(`/schedules/${ravindu.userId}`, { data: { programStartDate: today } });
    try {
      const res = await ravindu.api.get('/videos/6/playback', { params: { courseSlug: 'ai-business-grooming' } });
      expect([403, 404]).toContain(res.status());
      const beat = await ravindu.api.post('/videos/6/progress', {
        params: { courseSlug: 'ai-business-grooming' }, data: { positionSec: 30, furthestPositionSec: 30 },
      });
      expect([403, 404], 'watch progress recorded for a locked lesson').toContain(beat.status());
    } finally {
      await hr.api.put(`/schedules/${ravindu.userId}`, { data: { programStartDate: schedule.programStartDate } });
    }
  });

  test('SEC-10 employees only see published courses assigned to their company', async () => {
    const slug = `e2e-draft-${Date.now()}`;
    const overview = await (await admin.api.get('/courses/admin/overview')).json();
    const phase = Math.max(...overview.map((c: { phase: number }) => c.phase)) + 1;
    const created = await admin.api.post('/courses', {
      data: {
        slug, phase, title: 'E2E Draft', subtitle: 'Not for employees', totalDuration: '10 min', level: 'Foundational',
        presenterIds: [], sections: [{ id: 1, title: 'Secret lesson', duration: '10 min' }],
        schedule: { startDate: '2026-01-01', videosPerRelease: 2, releaseIntervalDays: 7 },
      },
    });
    expect(created.status()).toBe(201);
    try {
      const mine = await (await ravindu.api.get('/courses')).json();
      expect(mine.map((c: { slug: string }) => c.slug)).not.toContain(slug);
      expect((await ravindu.api.get(`/courses/${slug}`)).status(), 'draft course readable by an employee').toBe(404);
      const allQuizzes: Quiz[] = await (await ravindu.api.get('/quizzes')).json();
      expect(allQuizzes.length).toBeGreaterThan(0);
    } finally {
      await admin.api.delete(`/courses/${slug}`);
    }
  });

  test('SEC-11 HR and admin APIs are closed to employees', async () => {
    for (const path of ['/employees', '/users', '/companies', '/analytics/org', '/quizzes/company-overview', '/email-settings/overview']) {
      const status = (await ravindu.api.get(path)).status();
      expect(status, `employee GET ${path}`).toBeGreaterThanOrEqual(401);
      expect(status).toBeLessThan(500);
    }
  });

  test('SEC-12 an employee\'s alerts are only their own', async () => {
    for (const who of [ravindu, lisa]) {
      const alerts = await (await who.api.get('/notifications/alerts')).json();
      for (const a of alerts) expect(a.employeeId).toBe(who.userId);
    }
  });

  test('SEC-14 repeated wrong passwords pause the account', async () => {
    const anon = await anonymous();
    const email = 'nimal.bandara@globex.com'; // not used by other tests
    for (let i = 0; i < 5; i++) {
      expect((await anon.post('/auth/login', { data: { email, password: `guess-${i}`, deviceId: 'e2e-guess' } })).status()).toBe(401);
    }
    const blocked = await anon.post('/auth/login', { data: { email, password: 'password', deviceId: 'e2e-guess' } });
    expect(blocked.status(), 'even the right password is refused while paused').toBe(429);
    expect((await blocked.json()).message).toMatch(/Try again in \d+ minutes/);
  });

  test('SEC-13 watch progress cannot be fast-forwarded with a burst of requests', async () => {
    // Needs a lesson with an uploaded video; the demo data has none, so this runs only when one exists.
    const courses = await (await admin.api.get('/courses/admin/overview')).json();
    const withVideo = courses.find((c: { videosReady: number }) => c.videosReady > 0);
    test.skip(!withVideo, 'no uploaded lesson video in this database');
    const beat = () => ravindu.api.post('/videos/1/progress', {
      params: { courseSlug: withVideo.slug }, data: { positionSec: 99999, furthestPositionSec: 99999 },
    });
    const first = await beat();
    test.skip(!first.ok(), `lesson 1 of ${withVideo.slug} isn't open to this employee`);
    const before = Number((await first.json()).furthestPositionSeconds);
    const burst = await Promise.all(Array.from({ length: 60 }, beat));
    const after = Math.max(...await Promise.all(burst.filter((r) => r.ok()).map(async (r) => Number((await r.json()).furthestPositionSeconds))));
    expect(after - before, 'seconds of video credited for ~1 second of real time').toBeLessThan(40);
  });
});
