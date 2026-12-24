'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, Clock, Lock, Play, X } from 'lucide-react';

import { Avatar, Badge, Button, Card, ProgressBar, ProgressRing, type BadgeTone } from '@/components/ui';
import { PresenterAvatar } from '@/components/dashboard/shared/PresenterAvatar';
import type { Course } from '@/data/courses';
import type { CourseUserProgress, QuizDef } from '@/data/quizzes';
import type { Presenter } from '@/data/presenters';
import { presenterApi, progressApi, quizApi, scheduleApi } from '@/lib/services';
import { cn, parseDate } from '@/lib/utils';

import { SecureVideoPlayer } from './SecureVideoPlayer';
import { QuizPanel } from './QuizPanel';
import { SeriesFeedbackCard } from './feedback/SeriesFeedbackCard';
import {
  courseStartFor, lessonStates, nextLesson, nextStepAfterLesson, timedSections, type LessonState,
} from './lessonFlow';

export interface CoursePageProps {
  course: Course;
  /** Server-computed (joinedAt-based) start; overridden client-side by the HR schedule when set. */
  startDateOverride?: string;
}

type EView = LessonState;

/** Seconds the "Up next" card counts down before the next lesson starts on its own. */
const UP_NEXT_SECONDS = 5;

export function CoursePage({ course, startDateOverride }: CoursePageProps) {
  const { data: session } = useSession();
  const userId = session?.user?.id ?? '';

  const [progress, setProgress] = useState<CourseUserProgress | null>(null);
  const [quizzes, setQuizzes] = useState<QuizDef[]>([]);
  const [presenters, setPresenters] = useState<Presenter[]>([]);
  /** When this series opens for the learner; null while the series before it is unfinished. */
  const [scheduleStart, setScheduleStart] = useState<string | null | undefined>(startDateOverride);
  const [activeId, setActiveId] = useState<number | null>(null);
  /** Next lesson queued to start once the current one is finished. */
  const [upNextId, setUpNextId] = useState<number | null>(null);
  /** Lesson opened by auto-advance, whose video should start on its own. */
  const [autoPlayId, setAutoPlayId] = useState<number | null>(null);
  /** Lesson whose video just ended with its quiz still to pass — scroll the quiz into view. */
  const [focusQuizId, setFocusQuizId] = useState<number | null>(null);
  const activeIdRef = useRef<number | null>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const quizRef = useRef<HTMLDivElement>(null);
  const upNextRef = useRef<HTMLDivElement>(null);

  // Load per-user progress, course quizzes, the HR schedule, and presenters.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    Promise.all([
      progressApi.getForUserCourse(userId, course.slug),
      quizApi.listForCourse(course.slug),
      scheduleApi.getForEmployee(userId),
      presenterApi.list(),
    ]).then(([p, qs, sched, allPresenters]) => {
      if (!active) return;
      setProgress(p);
      setQuizzes(qs);
      const byId = new Map(allPresenters.map((pr) => [pr.id, pr]));
      setPresenters(course.presenterIds.map((id) => byId.get(id)).filter((pr): pr is Presenter => !!pr));
      if (sched) setScheduleStart(courseStartFor(course, sched));
    });
    return () => { active = false; };
  }, [userId, course.slug, course.phase, course.presenterIds]);

  const reloadProgress = useCallback(async () => {
    if (!userId) return null;
    const p = await progressApi.getForUserCourse(userId, course.slug);
    setProgress(p);
    return p;
  }, [userId, course.slug]);

  const quizBySection = useMemo(() => {
    const map: Record<number, QuizDef> = {};
    for (const q of quizzes) map[q.sectionId] = q;
    return map;
  }, [quizzes]);

  const timed = useMemo(() => timedSections(course, new Date(), scheduleStart), [course, scheduleStart]);

  const eviews: EView[] = useMemo(() => lessonStates(timed, quizBySection, progress), [timed, progress, quizBySection]);

  // Default selection: the lesson to continue with (where a returning learner left off).
  // With every lesson done, the last one: earlier lessons close once the next is started.
  useEffect(() => {
    if (progress === null) return;
    const firstOpen = nextLesson(eviews) ?? [...eviews].reverse().find((v) => v.done) ?? eviews[0];
    setActiveId((prev) => prev ?? firstOpen?.id ?? null);
  }, [progress, eviews]);

  const active = eviews.find((v) => v.id === activeId) ?? eviews[0];
  activeIdRef.current = active?.id ?? null;

  // Video ended or quiz passed: open the quiz if it's still to pass, otherwise queue the
  // next lesson when it's released. Decided on fresh progress so a just-saved watch counts.
  const onLessonFinished = useCallback(async (sectionId: number) => {
    const p = await reloadProgress().catch(() => null);
    // The learner moved to another lesson in the meantime — leave them there.
    if (!p || activeIdRef.current !== sectionId) return;
    const step = nextStepAfterLesson(sectionId, timed, quizBySection, p);
    if (step.kind === 'take-quiz') setFocusQuizId(step.sectionId);
    else if (step.kind === 'play-next') setUpNextId(step.sectionId);
  }, [reloadProgress, timed, quizBySection]);

  const openLesson = useCallback((id: number, autoPlay: boolean) => {
    setUpNextId(null);
    setFocusQuizId(null);
    setAutoPlayId(autoPlay ? id : null);
    setActiveId(id);
  }, []);

  const startUpNext = useCallback(() => {
    if (upNextId == null) return;
    openLesson(upNextId, true);
    playerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [upNextId, openLesson]);

  // Bring the quiz / "Up next" card into view once it has rendered.
  useEffect(() => {
    if (focusQuizId == null || focusQuizId !== active?.id || !active.videoDone) return;
    quizRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setFocusQuizId(null);
  }, [focusQuizId, active]);
  useEffect(() => {
    if (upNextId != null) upNextRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [upNextId]);

  const upNext = upNextId != null ? eviews.find((v) => v.id === upNextId && v.accessible) : undefined;

  const completedCount = eviews.filter((v) => v.done).length;
  const progressPct = eviews.length === 0 ? 0 : Math.round((completedCount / eviews.length) * 100);
  // Once every lesson is done, feedback moves up under the progress bar.
  const finished = progress !== null && eviews.length > 0 && completedCount === eviews.length;
  const feedbackCard = progress !== null && (
    <SeriesFeedbackCard seriesSlug={course.slug} seriesTitle={course.title} completedLessons={completedCount} />
  );

  return (
    <div className="flex flex-col gap-5 py-1 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <CourseHeader course={course} completedCount={completedCount} progressPct={progressPct} />

        <Card padding="md">
          <div className="mb-3 flex items-center justify-between text-[13px] font-semibold">
            <span className="text-text3">Series Progress</span>
            <span className="text-cyan glow-text-cyan">{progressPct}%</span>
          </div>
          <ProgressBar value={progressPct} />
        </Card>

        {finished && feedbackCard}

        {active && (
          <div ref={playerRef} className="scroll-mt-4">
            <PlayerArea
              key={active.id}
              section={active}
              courseSlug={course.slug}
              autoPlay={autoPlayId === active.id}
              onCompleted={reloadProgress}
              onEnded={() => onLessonFinished(active.id)}
            />
          </div>
        )}
        {active && <ActiveSectionCard section={active} totalSections={eviews.length} />}

        {/* Quiz: appears only once the lesson video is done */}
        {active?.quiz && active.videoDone && (
          <div ref={quizRef} className="scroll-mt-4">
            <QuizPanel
              key={active.quiz.id}
              quiz={active.quiz}
              userId={userId}
              courseSlug={course.slug}
              passed={active.quizPassed}
              onPassed={() => onLessonFinished(active.id)}
            />
          </div>
        )}
        {active?.quiz && !active.videoDone && active.accessible && (
          <Card padding="md" className="flex items-center gap-3 text-text3">
            <Lock size={15} /> <span className="text-[13px] font-semibold">Finish the video to unlock this lesson&apos;s quiz.</span>
          </Card>
        )}

        {upNext && (
          <div ref={upNextRef} className="scroll-mt-4">
            <UpNextCard key={upNext.id} section={upNext} onStart={startUpNext} onCancel={() => setUpNextId(null)} />
          </div>
        )}

        <PresenterStrip presenters={presenters} course={course} />

        {!finished && feedbackCard}
      </div>

      <SectionsRail sections={eviews} activeId={active?.id ?? null} onSelect={(id) => openLesson(id, false)} schedule={course.schedule} start={scheduleStart === undefined ? course.schedule.startDate : scheduleStart} />
    </div>
  );
}

// ─── Header ──────────────────────────────────────────────────────────────────

function CourseHeader({ course, completedCount, progressPct }: { course: Course; completedCount: number; progressPct: number }) {
  return (
    <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <h1 className="mb-2 font-display text-2xl font-extrabold leading-tight tracking-tight text-text glow-text-cyan sm:text-[30px]">{course.title}</h1>
        <p className="max-w-xl text-[13.5px] font-medium leading-relaxed text-text2">{course.subtitle}</p>
      </div>
      <Card glow padding="none" className="flex flex-shrink-0 items-center gap-4 px-5 py-4">
        <ProgressRing value={progressPct} />
        <div>
          <div className="font-display text-[28px] font-extrabold leading-none tracking-tight text-text">{completedCount} / {course.sections.length}</div>
          <div className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-text3">Complete</div>
        </div>
      </Card>
    </div>
  );
}

// ─── Player ──────────────────────────────────────────────────────────────────

function PlayerArea({ section, courseSlug, autoPlay, onCompleted, onEnded }: {
  section: EView;
  courseSlug: string;
  autoPlay: boolean;
  onCompleted: () => void;
  onEnded: () => void;
}) {
  if (!section.accessible) {
    if (section.blockedBySeries) return <SeriesLocked />;
    return section.blockedBySequence
      ? <SequenceLocked />
      : <DripLocked section={section} />;
  }

  return (
    <SecureVideoPlayer
      courseSlug={courseSlug}
      sectionId={section.id}
      title={section.title}
      autoPlay={autoPlay}
      finished={section.done}
      onCompleted={onCompleted}
      onEnded={onEnded}
    />
  );
}

// ─── Up next ──────────────────────────────────────────────────────────────────

function UpNextCard({ section, onStart, onCancel }: { section: EView; onStart: () => void; onCancel: () => void }) {
  const [secondsLeft, setSecondsLeft] = useState(UP_NEXT_SECONDS);

  useEffect(() => {
    if (secondsLeft <= 0) {
      onStart();
      return;
    }
    const id = window.setTimeout(() => setSecondsLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(id);
  }, [secondsLeft, onStart]);

  return (
    <Card accent glow padding="md" className="flex flex-col gap-3 pl-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-text3">Up next · starting in {secondsLeft}s</div>
        <div className="truncate font-display text-[15px] font-extrabold text-text">Lesson {section.id}: {section.title}</div>
      </div>
      <div className="flex flex-shrink-0 gap-2">
        <Button onClick={onStart}><Play size={14} /> Play now</Button>
        <Button variant="ghost" onClick={onCancel}><X size={14} /> Cancel</Button>
      </div>
    </Card>
  );
}

function SequenceLocked() {
  return (
    <Card padding="lg" className="flex flex-col items-center gap-4 p-10 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><Lock size={28} /></div>
      <div className="space-y-1">
        <p className="font-display text-xl font-extrabold tracking-tight text-text">Finish the previous lesson first</p>
        <p className="max-w-md text-sm font-medium leading-relaxed text-text2">Complete the prior lesson&apos;s video and pass its quiz to unlock this one.</p>
      </div>
    </Card>
  );
}

function SeriesLocked() {
  return (
    <Card padding="lg" className="flex flex-col items-center gap-4 p-10 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><Lock size={28} /></div>
      <div className="space-y-1">
        <p className="font-display text-xl font-extrabold tracking-tight text-text">Finish the previous series first</p>
        <p className="max-w-md text-sm font-medium leading-relaxed text-text2">This series opens as soon as you finish every lesson of the series before it.</p>
      </div>
    </Card>
  );
}

function DripLocked({ section }: { section: EView }) {
  return (
    <Card padding="lg" className="flex flex-col items-center gap-4 p-10 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><Lock size={28} /></div>
      <div className="space-y-1">
        <p className="font-display text-xl font-extrabold tracking-tight text-text">This lesson is not released yet</p>
        <p className="max-w-md text-sm font-medium leading-relaxed text-text2">Lessons unlock on a fixed schedule. This one becomes available on the date below.</p>
      </div>
      <div className="flex items-center gap-3 rounded-cin border border-border bg-cyan-dimmer px-5 py-3">
        <CalendarClock size={18} className="text-cyan" />
        <div className="text-left">
          <div className="text-[11px] font-bold uppercase tracking-wider text-text3">Unlocks on</div>
          <div className="font-display text-lg font-extrabold tracking-tight text-text">{formatLongDate(section.unlockAt)}</div>
        </div>
      </div>
    </Card>
  );
}

// ─── Active section card ──────────────────────────────────────────────────────

function ActiveSectionCard({ section, totalSections }: { section: EView; totalSections: number }) {
  return (
    <Card accent padding="md" className="flex flex-col gap-3 pl-6 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <div className="mb-2 flex items-center gap-2">
          <Badge tone="cyan">Lesson {section.id} of {totalSections}</Badge>
          {section.duration && <span className="flex items-center gap-1 text-[12px] font-semibold text-text3"><Clock size={11} /> {section.duration}</span>}
        </div>
        <h2 className="font-display text-xl font-extrabold tracking-tight text-text">{section.title}</h2>
      </div>
      <EffectiveBadge section={section} />
    </Card>
  );
}

function EffectiveBadge({ section }: { section: EView }) {
  if (section.done) return <Badge tone="teal"><CheckCircle2 size={11} /> Completed</Badge>;
  // Overdue takes priority over the generic "watch/quiz" hints — it's the most
  // urgent state and should look that way here, not just in the rail.
  if (section.effective === 'overdue') return <Badge tone="rose"><AlertTriangle size={11} /> Overdue</Badge>;
  if (section.effective === 'quiz-required') return <Badge tone="amber">Quiz required</Badge>;
  // Secure videos complete by watching — no manual shortcut.
  if (section.accessible && !section.videoDone) {
    return <Badge tone="cyan"><Lock size={11} /> Watch to complete</Badge>;
  }
  return null;
}

// ─── Presenters ───────────────────────────────────────────────────────────────

function PresenterStrip({ presenters, course }: { presenters: Presenter[]; course: Course }) {
  if (presenters.length === 0) {
    return (
      <Card padding="md" className="flex items-center gap-4">
        <Avatar name="TBA" size="md" tone="violet" />
        <div>
          <div className="font-display text-base font-extrabold tracking-tight text-text">Trainer to be announced</div>
          <div className="mt-0.5 text-[12px] font-semibold text-text3">{course.level}{course.totalDuration ? ` · ${course.totalDuration} total` : ''}</div>
        </div>
      </Card>
    );
  }
  const meta = `${presenters.length > 1 ? 'Co-Instructors' : 'Lead Instructor'} · ${course.level}${course.totalDuration ? ` · ${course.totalDuration} total` : ''}`;
  return (
    <div className="space-y-2.5">
      {presenters.map((presenter, idx) => (
        <Link key={presenter.id} href={`/dashboard/employee/presenters/${presenter.id}`} className="block">
          <Card interactive padding="md" className="group flex items-center gap-4">
            <PresenterAvatar presenter={presenter} size="md" tone={idx % 2 === 0 ? 'violet' : 'cyan'} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-base font-extrabold tracking-tight text-text">{presenter.name}</div>
              <div className="mt-0.5 truncate text-[12px] font-semibold text-text3">{idx === 0 ? meta : presenter.title}</div>
            </div>
            <ChevronRight size={16} className="text-text3 transition-colors group-hover:text-cyan" />
          </Card>
        </Link>
      ))}
    </div>
  );
}

// ─── Right rail ──────────────────────────────────────────────────────────────

function SectionsRail({ sections, activeId, onSelect, schedule, start }: {
  sections: EView[];
  activeId: number | null;
  onSelect: (id: number) => void;
  schedule: Course['schedule'];
  /** When the series opens for this learner; null until the series before it is finished. */
  start: string | null;
}) {
  const lockedCount = sections.filter((v) => v.effective === 'locked').length;
  return (
    <aside className="flex w-full flex-col lg:w-[300px] lg:min-w-[300px]">
      <div className="mb-3.5 flex items-center justify-between">
        <h3 className="font-display text-[17px] font-extrabold text-text">Lessons</h3>
        <Badge tone="cyan">{sections.length} lessons</Badge>
      </div>
      <ul className="space-y-2.5">
        {sections.map((section) => (
          <li key={section.id}>
            <SectionRow section={section} isActive={activeId === section.id} onClick={() => section.accessible && onSelect(section.id)} />
          </li>
        ))}
      </ul>
      <div className="mt-3 space-y-1.5 rounded-cin border border-border bg-cyan-dimmer px-4 py-3 text-[11.5px] font-bold text-text2">
        <div className="flex items-center gap-2">
          <CalendarClock size={13} className="flex-shrink-0 text-cyan" />
          <span>Releases {schedule.videosPerRelease} lesson{schedule.videosPerRelease !== 1 ? 's' : ''} every {schedule.releaseIntervalDays}d</span>
        </div>
        <div className="text-text3">
          {seriesStartLine(start)}
        </div>
        {lockedCount > 0 && (
          <div className="flex items-center gap-2 text-text3"><Lock size={11} className="flex-shrink-0" /><span>{lockedCount} locked</span></div>
        )}
      </div>
    </aside>
  );
}

function SectionRow({ section, isActive, onClick }: { section: EView; isActive: boolean; onClick: () => void }) {
  const locked = !section.accessible;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={locked}
      className={cn(
        'group flex w-full items-start gap-3 rounded-cin border px-3.5 py-3.5 text-left transition-all duration-200',
        isActive ? 'border-border2 bg-cyan-dim shadow-glow' : 'border-border bg-panel hover:border-border2 hover:bg-cyan-dimmer',
        locked && 'cursor-not-allowed opacity-60 hover:border-border hover:bg-panel',
      )}
    >
      <span className={cn(
        'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-cin border text-[12px] font-extrabold transition-all',
        section.done ? 'border-teal/30 bg-teal/10 text-teal'
          : isActive ? 'border-border2 bg-cyan/[0.16] text-cyan'
          : 'border-border bg-cyan/[0.07] text-text3',
      )}>
        {section.done ? <CheckCircle2 size={15} /> : locked ? <Lock size={13} /> : section.id}
      </span>
      <div className="min-w-0 flex-1">
        <div className={cn('mb-1.5 text-[13px] font-bold leading-snug', isActive ? 'text-cyan' : 'text-text2')}>{section.title}</div>
        <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-text3">
          {section.duration && <span className="flex items-center gap-1"><Clock size={11} /> {section.duration}</span>}
          <RowBadge section={section} />
        </div>
      </div>
    </button>
  );
}

/** The lesson row's badge. A locked lesson says Locked even when it has a quiz (E4). */
export function rowBadge(section: Pick<EView, 'done' | 'effective'> & { quiz?: unknown }): { tone: BadgeTone; label: string } {
  if (section.done) return { tone: 'teal', label: 'Done' };
  if (section.effective === 'quiz-required') return { tone: 'amber', label: 'Quiz' };
  if (section.effective === 'overdue') return { tone: 'rose', label: 'Overdue' };
  if (section.effective === 'active') return { tone: 'cyan', label: 'Active' };
  return { tone: 'neutral', label: section.quiz ? 'Locked · Quiz' : 'Locked' };
}

function RowBadge({ section }: { section: EView }) {
  const { tone, label } = rowBadge(section);
  return <Badge tone={tone}>{label}</Badge>;
}

/** "Starts on …" for a series start still ahead, "Started on …" once it has passed (E8). */
export function seriesStartLine(start: string | null | undefined, now: Date = new Date()): string {
  if (!start) return 'Opens when you finish the previous series';
  const day = parseDate(start);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return `${day.getTime() > today.getTime() ? 'Starts' : 'Started'} on ${formatLongDate(day)}`;
}

function formatLongDate(date: Date): string {
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
