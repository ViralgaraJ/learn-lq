import { buildSectionViews, type Course, type SectionView } from '@/data/courses';
import type { CourseUserProgress, EmployeeSchedule, QuizDef } from '@/data/quizzes';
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
  /** Locked because the series before this one isn't finished yet. */
  blockedBySeries: boolean;
}

/** A drip-timed lesson; `seriesLocked` when its whole series hasn't opened for this learner. */
export interface TimedSection extends SectionView {
  seriesLocked?: boolean;
}

/**
 * The course's first day for this learner, from the server: their program start for the
 * first series, else the day they finished the series before it. Null while that series is
 * unfinished. Without the server's dates (local mode) it falls back to one week per phase.
 */
export function courseStartFor(
  course: Pick<Course, 'slug' | 'phase'>,
  schedule?: Pick<EmployeeSchedule, 'programStartDate' | 'seriesStarts'> | null,
): string | null | undefined {
  if (!schedule) return undefined;
  if (schedule.seriesStarts) return schedule.seriesStarts[course.slug] ?? null;
  return schedule.programStartDate ? addDaysToDate(schedule.programStartDate, (course.phase - 1) * 7) : undefined;
}

/**
 * Drip timing for the course, ignoring the static `completed` flags (done is per learner).
 * A null start means the series hasn't opened yet: every lesson is locked.
 */
export function timedSections(course: Course, now: Date, startDate?: string | null): TimedSection[] {
  const views = buildSectionViews(
    { ...course, sections: course.sections.map((s) => ({ ...s, completed: false })) },
    now,
    startDate ? { startDate } : undefined,
  );
  if (startDate !== null) return views;
  return views.map((v) => ({ ...v, status: 'locked', daysUntilUnlock: undefined, seriesLocked: true }));
}

/**
 * Each lesson's state for this learner. A lesson is reachable once it's released and every
 * lesson before it is done (video watched and quiz, if any, passed).
 */
export function lessonStates(
  timed: TimedSection[],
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
    out.push({
      ...v, quiz, videoDone, quizPassed, accessible, done, effective,
      blockedBySequence: dripUnlocked && !prevDone,
      blockedBySeries: !!v.seriesLocked,
    });
    prevDone = done;
  }
  return out;
}

/** The lesson to continue with: the first one open and not yet done. */
export function nextLesson<T extends Pick<LessonState, 'accessible' | 'done'>>(lessons: T[]): T | undefined {
  return lessons.find((l) => l.accessible && !l.done);
}

/** Closer than this to the end, a resume would only replay the last frames: start over instead. */
const RESUME_END_MARGIN_SEC = 5;
/** Stopping in the first few seconds isn't worth resuming. */
const RESUME_MIN_SEC = 3;

/**
 * Where a lesson video should open: where the learner last stopped, or the start when the
 * video is finished (rewatching) or barely begun.
 */
export function resumeAt(grant: {
  durationSeconds: number | null;
  furthestPositionSeconds: number;
  lastPositionSeconds?: number;
  completed: boolean;
}): number {
  if (grant.completed) return 0;
  const furthest = grant.furthestPositionSeconds || 0;
  const pos = Math.min(grant.lastPositionSeconds || furthest, furthest);
  if (pos < RESUME_MIN_SEC) return 0;
  if (grant.durationSeconds && pos >= grant.durationSeconds - RESUME_END_MARGIN_SEC) return 0;
  return Math.floor(pos);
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
