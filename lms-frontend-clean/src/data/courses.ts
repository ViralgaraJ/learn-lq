/**
 * Course catalog — derived from the 7-phase LMS curriculum.
 *
 * This module is the single source of truth for sidebar links,
 * the course player, the presenter pages, the topbar progress meter,
 * and the HR / admin analytics.
 *
 * Drip-release model
 * ------------------
 * Each course has a `schedule` defining when sections unlock. Sections
 * are grouped into "windows" of `videosPerRelease` (default 2). A window
 * unlocks at `startDate + windowIndex * releaseIntervalDays` and its
 * deadline equals the unlock date of the next window. Status (done /
 * active / overdue / locked) is derived from the schedule + completion
 * state at render time — never stored on the section record itself.
 *
 * `Course` values are intentionally serializable (no function refs) so
 * React Server Components can pass them into client components. Icons
 * live in `courseIcons.ts` and are looked up by slug at render time.
 *
 * Slugs are stable URL identifiers and must not change without a
 * corresponding redirect rule.
 */

import { parseDate } from '@/lib/utils';

export interface CourseSection {
  id: number;
  title: string;
  /** Display string e.g. "15 min". */
  /** The processed video's real length ("12:24"); null until a video is processed. */
  duration?: string | null;
  completed: boolean;
}

export interface CourseSchedule {
  /** ISO date — the moment the first window unlocks. */
  startDate: string;
  /** How many sections unlock per release window (default 2). */
  videosPerRelease: number;
  /** How often a new window unlocks, in days (default 7 = weekly). */
  releaseIntervalDays: number;
}

export interface Course {
  slug: string;
  /** Phase number from the curriculum (1-7). */
  phase: number;
  title: string;
  subtitle: string;
  /** Aggregate runtime e.g. "4h 30m". */
  /** Sum of the lessons' real lengths ("3h 20m"); null when none is known yet. */
  totalDuration: string | null;
  level: 'Foundational' | 'Intermediate' | 'Advanced';
  /** Presenter IDs that map to PRESENTERS in presenters.ts. */
  presenterIds: string[];
  sections: CourseSection[];
  schedule: CourseSchedule;
}

export type SectionStatus = 'done' | 'active' | 'overdue' | 'locked';

export interface SectionTiming {
  status: SectionStatus;
  unlockAt: Date;
  deadlineAt: Date;
  /** When status === 'active'. */
  daysUntilDeadline?: number;
  /** When status === 'locked'. */
  daysUntilUnlock?: number;
  /** When status === 'overdue'. */
  daysOverdue?: number;
}

export interface SectionView extends CourseSection, SectionTiming {
  index: number;
}

function buildSections(titles: string[], completedThrough: number): CourseSection[] {
  return titles.map((title, idx) => ({
    id: idx + 1,
    title,
    duration: `${10 + ((idx * 3) % 12)} min`,
    completed: idx < completedThrough,
  }));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Demo start dates picked relative to today (2026-05-24) so every status
 * shows up across the catalog when the UI first renders.
 */
export const COURSES: Course[] = [
  {
    slug:          'self-awareness-foundation',
    phase:         1,
    title:         'Self Awareness & Foundation',
    subtitle:      'Take ownership of your career and life. Build the mindset, discipline, and integrity that every great leader stands on.',
    totalDuration: '3h 20m',
    level:         'Foundational',
    presenterIds:  ['nayomal-balasuriya'],
    sections: buildSections(
      [
        'Taking Ownership of Your Career & Life',
        'Growth Mindset vs Fixed Mindset (Executive Perspective)',
        'Understanding Your Strengths & Weaknesses',
        'Emotional Intelligence at Work',
        'Self-Discipline & Personal Accountability',
        'Managing Stress & Mental Resilience',
        'Building Confidence Without Ego',
        'Values, Ethics & Professional Integrity',
      ],
      8,
    ),
    schedule: { startDate: '2026-03-01', videosPerRelease: 2, releaseIntervalDays: 7 },
  },
  {
    slug:          'personal-productivity-habits',
    phase:         2,
    title:         'Personal Productivity & Habits',
    subtitle:      'Redesign how you spend your week. Replace busy with focused, and willpower with systems you can actually keep.',
    totalDuration: '3h 40m',
    level:         'Intermediate',
    presenterIds:  ['bathiya-arthnayake', 'ramidu-randeni'],
    sections: buildSections(
      [
        'Time Management for Busy Executives',
        'Priority Management vs Task Management',
        'Goal Setting That Actually Works',
        'Building High-Performance Daily Habits',
        'Focus, Deep Work & Eliminating Distractions',
        'Overcoming Procrastination',
        'Energy Management (Not Just Time)',
        'Work–Life Balance in the Sri Lankan Context',
      ],
      4,
    ),
    schedule: { startDate: '2026-04-19', videosPerRelease: 2, releaseIntervalDays: 7 },
  },
  {
    slug:          'communication-interpersonal',
    phase:         3,
    title:         'Communication & Interpersonal Skills',
    subtitle:      'Communicate with clarity, empathy, and presence — even in the conversations you would rather avoid.',
    totalDuration: '3h 30m',
    level:         'Intermediate',
    presenterIds:  ['wasana-maithree'],
    sections: buildSections(
      [
        'Professional Communication Skills',
        'Active Listening & Empathy',
        'Assertiveness Without Aggression',
        'Handling Difficult Conversations',
        'Giving & Receiving Feedback Effectively',
        'Business Etiquette & Executive Presence',
        'Managing Conflict at Work',
        'Influencing Without Authority',
      ],
      3,
    ),
    schedule: { startDate: '2026-05-10', videosPerRelease: 2, releaseIntervalDays: 7 },
  },
  {
    slug:          'leadership-management',
    phase:         4,
    title:         'Leadership & Management Skills',
    subtitle:      'Make the jump from individual contributor to trusted, decisive, ethical leader of teams.',
    totalDuration: '4h 30m',
    level:         'Advanced',
    presenterIds:  ['suranga-thennakoon'],
    sections: buildSections(
      [
        'Transitioning from Staff to Leader',
        'Leadership Styles & When to Use Them',
        'Building Trust as a Leader',
        'Decision-Making Under Pressure',
        'Delegation Skills (Common Executive Mistakes)',
        'Motivating & Engaging Teams',
        'Coaching & Mentoring Team Members',
        'Managing Poor Performance',
        'Leading Through Change',
        'Ethical Leadership & Responsibility',
      ],
      2,
    ),
    schedule: { startDate: '2026-05-17', videosPerRelease: 2, releaseIntervalDays: 7 },
  },
  {
    slug:          'career-growth-excellence',
    phase:         5,
    title:         'Career Growth & Professional Excellence',
    subtitle:      'Plan the next decade of your career — personal brand, networking, presence, and political fluency.',
    totalDuration: '3h 30m',
    level:         'Advanced',
    presenterIds:  ['yasas-hewage'],
    sections: buildSections(
      [
        'Career Planning & Personal Vision',
        'Building a Professional Personal Brand',
        'Workplace Politics — How to Navigate Ethically',
        'Networking for Career Growth',
        'Presentation Skills for Executives',
        'Continuous Learning & Upskilling',
        'Managing Career Growth',
        'Preparing for Senior Leadership Roles',
      ],
      0,
    ),
    schedule: { startDate: '2026-05-31', videosPerRelease: 2, releaseIntervalDays: 7 },
  },
  {
    slug:          'financial-life-future',
    phase:         6,
    title:         'Financial, Life & Future Readiness',
    subtitle:      'Build the financial foundation, health habits, and resilience that carry a career through good times and crises.',
    totalDuration: '2h 50m',
    level:         'Intermediate',
    presenterIds:  [], // TBA
    sections: buildSections(
      [
        'Personal Financial Discipline for Professionals',
        'Money Mindset & Long-Term Security',
        'Health, Wellness & Sustainable Performance',
        'Managing Family, Career & Social Expectations',
        'Crisis Handling in Personal & Professional Life',
        'Building Resilience for Uncertain Times',
      ],
      0,
    ),
    schedule: { startDate: '2026-06-14', videosPerRelease: 2, releaseIntervalDays: 7 },
  },
  {
    slug:          'ai-business-grooming',
    phase:         7,
    title:         'AI for Business & Personal Grooming',
    subtitle:      'Two tracks for the modern executive: how AI changes day-to-day work, and the etiquette that changes how the room reads you.',
    totalDuration: '2h 40m',
    level:         'Advanced',
    presenterIds:  ['hiran-amarasekara', 'prasanna-pathmanadan', 'abdus-salam'],
    sections: buildSections(
      [
        'AI for Business — Practical Overview',
        'AI Tools Every Executive Should Know',
        'Decision-Making with AI in the Loop',
        'Personal Grooming for Executives',
        'Business Etiquette in High-Stakes Rooms',
        'Guest Session with Abdus Salam',
      ],
      0,
    ),
    schedule: { startDate: '2026-06-28', videosPerRelease: 2, releaseIntervalDays: 7 },
  },
];

// ─── Lookups ─────────────────────────────────────────────────────────────────

export function getCourse(slug: string, courses: Course[] = COURSES): Course | undefined {
  return courses.find((c) => c.slug === slug);
}

/** First course that still has at least one not-yet-done unlocked section. */
/** The course an employee should land on, or undefined when none is assigned to them. */
export function getDefaultCourse(now: Date = new Date(), courses: Course[] = COURSES): Course | undefined {
  const candidate = courses.find((course) =>
    buildSectionViews(course, now).some((s) => s.status === 'active' || s.status === 'overdue'),
  );
  if (candidate) return candidate;
  // Fallback: first course with any incomplete section.
  return courses.find((c) => c.sections.some((s) => !s.completed)) ?? courses[0];
}

// ─── Schedule math ───────────────────────────────────────────────────────────

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function ceilDays(ms: number): number {
  return Math.max(0, Math.ceil(ms / DAY_MS));
}

export function getSectionTiming(
  course: Course,
  sectionIndex: number,
  now: Date = new Date(),
  scheduleOverride?: Partial<CourseSchedule>,
): SectionTiming {
  const schedule = scheduleOverride ? { ...course.schedule, ...scheduleOverride } : course.schedule;
  const { startDate, videosPerRelease, releaseIntervalDays } = schedule;
  const start = startOfDay(parseDate(startDate));
  const windowIdx = Math.floor(sectionIndex / videosPerRelease);
  const unlockAt   = new Date(start.getTime() + windowIdx * releaseIntervalDays * DAY_MS);
  const deadlineAt = new Date(start.getTime() + (windowIdx + 1) * releaseIntervalDays * DAY_MS);
  const today = startOfDay(now);
  const section = course.sections[sectionIndex];

  if (today.getTime() < unlockAt.getTime()) {
    return {
      status: 'locked',
      unlockAt,
      deadlineAt,
      daysUntilUnlock: ceilDays(unlockAt.getTime() - today.getTime()),
    };
  }
  if (section?.completed) {
    return { status: 'done', unlockAt, deadlineAt };
  }
  if (today.getTime() >= deadlineAt.getTime()) {
    return {
      status: 'overdue',
      unlockAt,
      deadlineAt,
      daysOverdue: ceilDays(today.getTime() - deadlineAt.getTime()),
    };
  }
  return {
    status: 'active',
    unlockAt,
    deadlineAt,
    daysUntilDeadline: ceilDays(deadlineAt.getTime() - today.getTime()),
  };
}

export function buildSectionViews(
  course: Course,
  now: Date = new Date(),
  scheduleOverride?: Partial<CourseSchedule>,
): SectionView[] {
  return course.sections.map((section, idx) => ({
    ...section,
    index: idx,
    ...getSectionTiming(course, idx, now, scheduleOverride),
  }));
}

// ─── Progress aggregations ───────────────────────────────────────────────────

export function getCourseProgress(course: Course): { completed: number; total: number; percent: number } {
  const total = course.sections.length;
  const completed = course.sections.filter((s) => s.completed).length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { completed, total, percent };
}

export function getOverallProgress(courses: Course[] = COURSES): { completed: number; total: number; percent: number } {
  let total = 0;
  let completed = 0;
  for (const course of courses) {
    total += course.sections.length;
    completed += course.sections.filter((s) => s.completed).length;
  }
  return { completed, total, percent: total === 0 ? 0 : Math.round((completed / total) * 100) };
}

export interface CourseStatusSummary {
  /** Dominant status to surface in compact UI (sidebar pill, list row, etc.). */
  badge: 'on-track' | 'due-soon' | 'overdue' | 'locked' | 'complete';
  label: string;
  /** Number of overdue sections (for badges/lists). */
  overdueCount: number;
  /** Soonest active section deadline (if any). */
  nextDeadlineAt?: Date;
  /** Soonest upcoming unlock date (if course hasn't started yet). */
  nextUnlockAt?: Date;
}

export function summarizeCourseStatus(course: Course, now: Date = new Date()): CourseStatusSummary {
  const views = buildSectionViews(course, now);
  const overdue = views.filter((v) => v.status === 'overdue');
  const active  = views.filter((v) => v.status === 'active');
  const locked  = views.filter((v) => v.status === 'locked');
  const done    = views.filter((v) => v.status === 'done');

  if (done.length === views.length) {
    return { badge: 'complete', label: 'Complete', overdueCount: 0 };
  }
  if (overdue.length > 0) {
    return {
      badge: 'overdue',
      label: overdue.length === 1 ? '1 overdue' : `${overdue.length} overdue`,
      overdueCount: overdue.length,
      nextDeadlineAt: active[0]?.deadlineAt,
    };
  }
  if (active.length > 0) {
    const next = active.reduce((a, b) => (a.deadlineAt < b.deadlineAt ? a : b));
    return {
      badge: next.daysUntilDeadline !== undefined && next.daysUntilDeadline <= 3 ? 'due-soon' : 'on-track',
      label: next.daysUntilDeadline === 0
        ? 'Due today'
        : next.daysUntilDeadline === 1
          ? 'Due tomorrow'
          : `Due in ${next.daysUntilDeadline}d`,
      overdueCount: 0,
      nextDeadlineAt: next.deadlineAt,
    };
  }
  if (locked.length === views.length) {
    const next = locked.reduce((a, b) => (a.unlockAt < b.unlockAt ? a : b));
    return {
      badge: 'locked',
      label: `Starts in ${next.daysUntilUnlock}d`,
      overdueCount: 0,
      nextUnlockAt: next.unlockAt,
    };
  }
  return { badge: 'on-track', label: 'In progress', overdueCount: 0 };
}

// ─── Per-employee course progress (real completion, not the static demo flags) ─

export interface EmployeeCourseProgress {
  slug: string;
  title: string;
  subtitle: string;
  level: Course['level'];
  phase: number;
  totalLessons: number;
  completedLessons: number;
  totalQuizzes: number;
  passedQuizzes: number;
  percent: number;
  status: 'completed' | 'in-progress' | 'not-started';
  /** Set when the series hasn't opened for this employee yet: why, e.g. "Opens on March 2, 2027" (E2). */
  lockedReason?: string;
}

/**
 * Why a series the employee hasn't started can't be started yet, or undefined when it's open.
 * `start` is their own first day for it (courseStartFor): null while the series before it is
 * unfinished, undefined when unknown (then nothing is claimed).
 */
export function seriesLockedReason(start: string | null | undefined, now: Date = new Date()): string | undefined {
  if (start === undefined) return undefined;
  if (start === null) return 'Opens when you finish the previous series';
  const opens = parseDate(start);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (opens.getTime() <= today.getTime()) return undefined;
  return `Opens on ${opens.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`;
}

/**
 * Summarises one employee's real completion for a course: a lesson only
 * counts as done once its video is watched *and* its quiz (if any) is
 * passed. Used by both "My Courses" and "My Progress" so the two pages
 * never disagree on what "done" means.
 */
export function summarizeEmployeeCourse(
  course: Course,
  progress: { videoCompleted: Record<number, boolean>; quizPassed: Record<string, boolean> },
  quizzes: { id: string; sectionId: number }[],
  /** The employee's own start for this series (courseStartFor), to tell when it's still locked. */
  start?: string | null,
  now: Date = new Date(),
): EmployeeCourseProgress {
  const quizBySection = new Map(quizzes.map((q) => [q.sectionId, q]));

  let completedLessons = 0;
  for (const section of course.sections) {
    const videoDone = !!progress.videoCompleted[section.id];
    const quiz = quizBySection.get(section.id);
    const quizPassed = quiz ? !!progress.quizPassed[quiz.id] : true;
    if (videoDone && quizPassed) completedLessons++;
  }

  const totalLessons = course.sections.length;
  const passedQuizzes = quizzes.filter((q) => progress.quizPassed[q.id]).length;
  const percent = totalLessons === 0 ? 0 : Math.round((completedLessons / totalLessons) * 100);
  const status: EmployeeCourseProgress['status'] =
    completedLessons === 0 ? 'not-started' : completedLessons === totalLessons ? 'completed' : 'in-progress';

  return {
    slug: course.slug,
    title: course.title,
    subtitle: course.subtitle,
    level: course.level,
    phase: course.phase,
    totalLessons,
    completedLessons,
    totalQuizzes: quizzes.length,
    passedQuizzes,
    percent,
    status,
    lockedReason: status === 'not-started' ? seriesLockedReason(start, now) : undefined,
  };
}
