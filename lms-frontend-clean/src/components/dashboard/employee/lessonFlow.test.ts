import { describe, it, expect } from 'vitest';

import type { SectionView } from '@/data/courses';
import type { QuizDef } from '@/data/quizzes';

import { makeCourse } from '@/test/fixtures';

import { courseStartFor, lessonStates, nextLesson, nextStepAfterLesson, resumeAt, timedSections } from './lessonFlow';

const sections = [
  { id: 1, status: 'done' as const },
  { id: 2, status: 'active' as const },
  { id: 3, status: 'locked' as const },
];
const quizzes = { 1: { id: 'q1' }, 2: { id: 'q2' } };

describe('nextStepAfterLesson', () => {
  it('opens the quiz when the video is done but the quiz is not passed', () => {
    const step = nextStepAfterLesson(1, sections, quizzes, { videoCompleted: { 1: true }, quizPassed: {} });
    expect(step).toEqual({ kind: 'take-quiz', sectionId: 1 });
  });

  it('moves to the next released lesson once the quiz is passed', () => {
    const step = nextStepAfterLesson(1, sections, quizzes, { videoCompleted: { 1: true }, quizPassed: { q1: true } });
    expect(step).toEqual({ kind: 'play-next', sectionId: 2 });
  });

  it('moves straight on when the lesson has no quiz', () => {
    const step = nextStepAfterLesson(1, sections, {}, { videoCompleted: { 1: true }, quizPassed: {} });
    expect(step).toEqual({ kind: 'play-next', sectionId: 2 });
  });

  it('stays when the next lesson is not released yet', () => {
    const step = nextStepAfterLesson(2, sections, quizzes, { videoCompleted: { 2: true }, quizPassed: { q2: true } });
    expect(step).toEqual({ kind: 'stay' });
  });

  it('stays on the last lesson', () => {
    const step = nextStepAfterLesson(3, sections, {}, { videoCompleted: { 3: true }, quizPassed: {} });
    expect(step).toEqual({ kind: 'stay' });
  });

  it('stays while the server has not recorded the video as watched', () => {
    const step = nextStepAfterLesson(1, sections, quizzes, { videoCompleted: {}, quizPassed: {} });
    expect(step).toEqual({ kind: 'stay' });
  });
});

describe('resumeAt', () => {
  const grant = { durationSeconds: 600, furthestPositionSeconds: 300, lastPositionSeconds: 200, completed: false };

  it('opens where the learner stopped', () => {
    expect(resumeAt(grant)).toBe(200);
  });

  it('never opens past what was really watched', () => {
    expect(resumeAt({ ...grant, lastPositionSeconds: 450 })).toBe(300);
  });

  it('falls back to the furthest point when no stop position was saved', () => {
    expect(resumeAt({ ...grant, lastPositionSeconds: 0 })).toBe(300);
  });

  it('starts over for a finished video, a barely started one, or one stopped at the very end', () => {
    expect(resumeAt({ ...grant, completed: true })).toBe(0);
    expect(resumeAt({ ...grant, furthestPositionSeconds: 2, lastPositionSeconds: 2 })).toBe(0);
    expect(resumeAt({ ...grant, durationSeconds: 203 })).toBe(0);
  });
});

describe('nextLesson', () => {
  const timed = [1, 2, 3, 4].map((id) => ({ id, status: id === 4 ? 'locked' : 'active' }) as SectionView);
  const quizBySection: Record<number, QuizDef | undefined> = { 2: { id: 'q2', sectionId: 2 } as QuizDef };

  it('continues with the first released lesson not yet finished', () => {
    const lessons = lessonStates(timed, quizBySection, { videoCompleted: { 1: true }, quizPassed: {} });
    expect(nextLesson(lessons)?.id).toBe(2);
  });

  it('stays on a lesson whose quiz is still to pass', () => {
    const lessons = lessonStates(timed, quizBySection, { videoCompleted: { 1: true, 2: true }, quizPassed: {} });
    expect(nextLesson(lessons)?.id).toBe(2);
    expect(lessons[1].effective).toBe('quiz-required');
  });

  it('has nothing to continue when every released lesson is done', () => {
    const lessons = lessonStates(timed, quizBySection, { videoCompleted: { 1: true, 2: true, 3: true }, quizPassed: { q2: true } });
    expect(nextLesson(lessons)).toBeUndefined();
  });
});

describe('series opening in order', () => {
  const schedule = { programStartDate: '2026-03-02', seriesStarts: { first: '2026-03-02', second: '2026-04-10' } };

  it('takes each series’ start from the server, null for one not open yet', () => {
    expect(courseStartFor({ slug: 'second', phase: 2 }, schedule)).toBe('2026-04-10');
    expect(courseStartFor({ slug: 'third', phase: 3 }, schedule)).toBeNull();
  });

  it('falls back to a week per phase without the server’s dates', () => {
    expect(courseStartFor({ slug: 'third', phase: 3 }, { programStartDate: '2026-03-02' })).toBe('2026-03-16');
    expect(courseStartFor({ slug: 'third', phase: 3 }, null)).toBeUndefined();
  });

  it('locks every lesson of a series that has not opened, as blocked by the series', () => {
    const course = makeCourse({ sectionCount: 3, startDate: '2026-01-01' });
    const lessons = lessonStates(timedSections(course, new Date(), null), {}, { videoCompleted: {}, quizPassed: {} });
    expect(lessons.every((l) => !l.accessible && l.blockedBySeries)).toBe(true);
    expect(nextLesson(lessons)).toBeUndefined();
  });
});
