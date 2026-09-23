import type { AttemptRecord, CourseUserProgress } from '@/data/quizzes';
import { USE_HTTP } from './client';
import { http } from './http';
import { readJSON, writeJSON } from './local';

const keyFor = (userId: string) => `lms:progress:${userId}`;

function emptyProgress(userId: string, courseSlug: string): CourseUserProgress {
  return { userId, courseSlug, videoCompleted: {}, quizPassed: {}, attempts: {} };
}

function readAll(userId: string): Record<string, CourseUserProgress> {
  return readJSON<Record<string, CourseUserProgress>>(keyFor(userId), {});
}

function readOne(userId: string, courseSlug: string): CourseUserProgress {
  return readAll(userId)[courseSlug] ?? emptyProgress(userId, courseSlug);
}

function writeOne(p: CourseUserProgress): CourseUserProgress {
  const map = readAll(p.userId);
  map[p.courseSlug] = p;
  writeJSON(keyFor(p.userId), map);
  return p;
}

export interface ProgressApi {
  getForUserCourse(userId: string, courseSlug: string): Promise<CourseUserProgress>;
  markVideoComplete(userId: string, courseSlug: string, sectionId: number): Promise<CourseUserProgress>;
  submitAttempt(
    userId: string,
    courseSlug: string,
    quizId: string,
    scorePct: number,
    passed: boolean,
    /** questionId -> selected option id(s). Sent so the backend can re-grade
     * authoritatively — employees never receive the real `correct` flags, so a
     * client-only score is never trustworthy for them. */
    answers?: Record<string, string[]>,
  ): Promise<CourseUserProgress>;
}

const local: ProgressApi = {
  async getForUserCourse(userId, courseSlug) {
    return readOne(userId, courseSlug);
  },
  async markVideoComplete(userId, courseSlug, sectionId) {
    const p = readOne(userId, courseSlug);
    p.videoCompleted = { ...p.videoCompleted, [sectionId]: true };
    return writeOne(p);
  },
  async submitAttempt(userId, courseSlug, quizId, scorePct, passed) {
    const p = readOne(userId, courseSlug);
    const attempt: AttemptRecord = { quizId, scorePct, passed, at: new Date().toISOString() };
    p.attempts = { ...p.attempts, [quizId]: [...(p.attempts[quizId] ?? []), attempt] };
    if (passed) p.quizPassed = { ...p.quizPassed, [quizId]: true };
    return writeOne(p);
  },
};

const remote: ProgressApi = {
  getForUserCourse: (userId, courseSlug) =>
    http<CourseUserProgress>(`/progress/${userId}/${encodeURIComponent(courseSlug)}`),
  markVideoComplete: (userId, courseSlug, sectionId) =>
    http<CourseUserProgress>(`/progress/${userId}/${encodeURIComponent(courseSlug)}/video`, {
      method: 'POST',
      body: JSON.stringify({ sectionId }),
    }),
  submitAttempt: (userId, courseSlug, quizId, scorePct, passed, answers) =>
    http<CourseUserProgress>(`/progress/${userId}/${encodeURIComponent(courseSlug)}/attempt`, {
      method: 'POST',
      body: JSON.stringify({ quizId, scorePct, passed, answers }),
    }),
};

export const progressApi: ProgressApi = USE_HTTP ? remote : local;
