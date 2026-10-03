import type { SectionView } from '@/data/courses';
import type { CourseUserProgress, QuizDef } from '@/data/quizzes';

/** What the course page should do once a lesson's video ends or its quiz is passed. */
export type NextStep =
  | { kind: 'take-quiz'; sectionId: number }
  | { kind: 'play-next'; sectionId: number }
  | { kind: 'stay' };

/**
 * Decide the next step for lesson `sectionId` from fresh progress: its quiz if it still
 * needs passing, else the next lesson when it's released. `sections` are the drip-timed
 * views in course order; the next lesson is reachable once this one is fully done, since
 * every lesson before it already had to be done for this one to open.
 */
export function nextStepAfterLesson(
  sectionId: number,
  sections: Pick<SectionView, 'id' | 'status'>[],
  quizBySection: Record<number, Pick<QuizDef, 'id'> | undefined>,
  progress: Pick<CourseUserProgress, 'videoCompleted' | 'quizPassed'>,
): NextStep {
  const idx = sections.findIndex((s) => s.id === sectionId);
  if (idx < 0 || !progress.videoCompleted[sectionId]) return { kind: 'stay' };

  const quiz = quizBySection[sectionId];
  if (quiz && !progress.quizPassed[quiz.id]) return { kind: 'take-quiz', sectionId };

  const next = sections[idx + 1];
  if (!next || next.status === 'locked') return { kind: 'stay' };
  return { kind: 'play-next', sectionId: next.id };
}
