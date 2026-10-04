import { describe, it, expect } from 'vitest';

import type { SectionView } from '@/data/courses';
import type { QuizDef } from '@/data/quizzes';

import { lessonStates, nextLesson, nextStepAfterLesson, resumePoint } from './lessonFlow';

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

describe('resumePoint', () => {
  it('resumes where the learner stopped', () => {
    expect(resumePoint({ lastPositionSeconds: 25, furthestPositionSeconds: 40, durationSeconds: 120 })).toBe(25);
  });

  it('never resumes past what was watched', () => {
    expect(resumePoint({ lastPositionSeconds: 90, furthestPositionSeconds: 30, durationSeconds: 120 })).toBe(30);
  });

  it('starts over once the end was reached', () => {
    expect(resumePoint({ lastPositionSeconds: 120, furthestPositionSeconds: 120, durationSeconds: 120 })).toBe(0);
    expect(resumePoint({ lastPositionSeconds: 119.5, furthestPositionSeconds: 120, durationSeconds: 120 })).toBe(0);
  });

  it('starts at the beginning with no saved position', () => {
    expect(resumePoint({ lastPositionSeconds: null, furthestPositionSeconds: 0, durationSeconds: 120 })).toBe(0);
    expect(resumePoint({ lastPositionSeconds: 0.4, furthestPositionSeconds: 10, durationSeconds: 120 })).toBe(0);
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
