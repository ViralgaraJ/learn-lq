import { describe, it, expect } from 'vitest';

import { nextStepAfterLesson } from './lessonFlow';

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
