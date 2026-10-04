import { buildSectionViews, type Course, type SectionView } from '@/data/courses';
import type { CourseUserProgress, QuizDef } from '@/data/quizzes';
import type { PlaybackGrant } from '@/lib/services/videos';
import { addDaysToDate } from '@/lib/utils';

export type Effective = 'locked' | 'active' | 'overdue' | 'quiz-required' | 'done';

/** A lesson as this learner sees it: released, reachable in order, and how far they got. */
export interface LessonState extends SectionView {
  quiz?: QuizDef;
  videoDone: boolean;
  quizPassed: boolean;
  accessible: boolean;
  done: boolean;
  effective: Effective;
  /** Locked because a prior lesson isn't finished (vs. drip date not reached). */
  blockedBySequence: boolean;
}

/** The course's first day for this learner: their HR-set program start, shifted by the course's phase. */
export function courseStartFor(course: Pick<Course, 'phase'>, programStartDate?: string | null): string | undefined {
  return programStartDate ? addDaysToDate(programStartDate, (course.phase - 1) * 7) : undefined;
}

/** Drip timing for the course, ignoring the static `completed` flags (done is per learner). */
export function timedSections(course: Course, now: Date, startDate?: string): SectionView[] {
  return buildSectionViews(
    { ...course, sections: course.sections.map((s) => ({ ...s, completed: false })) },
    now,
    startDate ? { startDate } : undefined,
  );
}

/**
 * Each lesson's state for this learner. A lesson is reachable once it's released and every
 * lesson before it is done (video watched and quiz, if any, passed).
 */
export function lessonStates(
  timed: SectionView[],
  quizBySection: Record<number, QuizDef | undefined>,
  progress: Pick<CourseUserProgress, 'videoCompleted' | 'quizPassed'> | null,
): LessonState[] {
  const out: LessonState[] = [];
  let prevDone: boolean = true;
  for (const v of timed) {
    const quiz = quizBySection[v.id];
    const videoDone = !!progress?.videoCompleted[v.id];
    const quizPassed = quiz ? !!progress?.quizPassed[quiz.id] : true;
    const dripUnlocked: boolean = v.status !== 'locked';
    const accessible: boolean = dripUnlocked && prevDone;
    const done: boolean = accessible && videoDone && quizPassed;
    let effective: Effective;
    if (!accessible) effective = 'locked';
    else if (done) effective = 'done';
    else if (videoDone && quiz && !quizPassed) effective = 'quiz-required';
    else effective = v.status === 'overdue' ? 'overdue' : 'active';
    out.push({ ...v, quiz, videoDone, quizPassed, accessible, done, effective, blockedBySequence: dripUnlocked && !prevDone });
    prevDone = done;
  }
  return out;
}

/** The lesson to continue with: the first one open and not yet done. */
export function nextLesson<T extends Pick<LessonState, 'accessible' | 'done'>>(lessons: T[]): T | undefined {
  return lessons.find((l) => l.accessible && !l.done);
}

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

/** Where to start: the last stopping point, or the start again once the end was reached. */
export function resumePoint(grant: Pick<PlaybackGrant, 'lastPositionSeconds' | 'furthestPositionSeconds' | 'durationSeconds'>): number {
  const at = Math.min(Number(grant.lastPositionSeconds) || 0, Number(grant.furthestPositionSeconds) || 0);
  const duration = Number(grant.durationSeconds) || 0;
  if (at < 1 || (duration > 0 && at >= duration - 1)) return 0;
  return at;
}
