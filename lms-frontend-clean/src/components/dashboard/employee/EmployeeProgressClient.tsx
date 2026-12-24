'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  Lock, AlertOctagon, ArrowRight, Award, BookOpen, CheckCircle2, ChevronRight, Clock, GraduationCap, PlayCircle, RotateCcw, TrendingUp,
} from 'lucide-react';

import { Badge, Card, PageHeader, ProgressBar, ProgressRing, StatCard, type BadgeTone } from '@/components/ui';
import { summarizeEmployeeCourse, type EmployeeCourseProgress } from '@/data/courses';
import { getCourseIcon } from '@/data/courseIcons';
import { overdueLessonCount, type DeadlineAlert } from '@/data/notifications';
import { courseApi, notificationApi, progressApi, quizApi, scheduleApi } from '@/lib/services';
import { courseStartFor } from '@/components/dashboard/employee/lessonFlow';
import { cn } from '@/lib/utils';

type CourseProgress = EmployeeCourseProgress;

interface QuizRow {
  quizId: string;
  quizTitle: string;
  courseSlug: string;
  courseTitle: string;
  bestScore: number | null;
  passingScorePct: number;
  attempts: number;
  passed: boolean;
}

export function EmployeeProgressClient() {
  const { data: session } = useSession();
  const userId = session?.user?.id ?? '';
  const [rows, setRows] = useState<CourseProgress[] | null>(null);
  const [quizRows, setQuizRows] = useState<QuizRow[]>([]);
  const [deadlines, setDeadlines] = useState<DeadlineAlert[]>([]);
  const [courseCount, setCourseCount] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    (async () => {
      const [courses, alerts, schedule] = await Promise.all([
        courseApi.list(),
        notificationApi.listAlerts().catch(() => [] as DeadlineAlert[]),
        scheduleApi.getForEmployee(userId).catch(() => null),
      ]);
      if (!active) return;
      setCourseCount(courses.length);
      setDeadlines(alerts);

      const perCourse = await Promise.all(
        courses.map(async (course) => {
          const [progress, quizzes] = await Promise.all([
            progressApi.getForUserCourse(userId, course.slug),
            quizApi.listForCourse(course.slug),
          ]);
          return { course, progress, quizzes };
        }),
      );
      if (!active) return;

      setRows(perCourse.map(({ course, progress, quizzes }) => summarizeEmployeeCourse(course, progress, quizzes, courseStartFor(course, schedule))));

      const flatQuizzes: QuizRow[] = perCourse.flatMap(({ course, progress, quizzes }) =>
        quizzes.map((quiz) => {
          const attempts = progress.attempts[quiz.id] ?? [];
          const bestScore = attempts.length === 0 ? null : Math.max(...attempts.map((a) => a.scorePct));
          return {
            quizId: quiz.id,
            quizTitle: quiz.title,
            courseSlug: course.slug,
            courseTitle: course.title,
            bestScore,
            passingScorePct: quiz.passingScorePct,
            attempts: attempts.length,
            passed: !!progress.quizPassed[quiz.id],
          };
        }));
      setQuizRows(flatQuizzes);
    })();
    return () => { active = false; };
  }, [userId]);

  const totals = useMemo(() => {
    if (!rows) return { lessons: 0, totalLessons: 0, quizzes: 0, started: 0, percent: 0 };
    const lessons = rows.reduce((a, r) => a + r.completedLessons, 0);
    const totalLessons = rows.reduce((a, r) => a + r.totalLessons, 0);
    const quizzes = rows.reduce((a, r) => a + r.passedQuizzes, 0);
    const started = rows.filter((r) => r.status !== 'not-started').length;
    const percent = totalLessons === 0 ? 0 : Math.round((lessons / totalLessons) * 100);
    return { lessons, totalLessons, quizzes, started, percent };
  }, [rows]);

  const overdue = useMemo(() => deadlines.filter((d) => d.type === 'overdue'), [deadlines]);
  const dueSoon = useMemo(() => deadlines.filter((d) => d.type === 'due-soon'), [deadlines]);
  const overdueLessons = useMemo(() => overdueLessonCount(deadlines), [deadlines]);
  const nextDeadlines = useMemo(
    () => [...deadlines].sort((a, b) => a.daysUntilDeadline - b.daysUntilDeadline).slice(0, 5),
    [deadlines],
  );

  const needsAttentionQuizzes = useMemo(
    () => [...quizRows].sort((a, b) => {
      const rank = (r: QuizRow) => (r.attempts === 0 ? 0 : r.passed ? 2 : 1);
      // Stable sort: within a rank, quizzes keep curriculum (phase) order.
      return rank(a) - rank(b);
    }),
    [quizRows],
  );

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="My Progress"
        subtitle="Your completion across every enrolled series — lessons finished, quizzes passed, and what's next."
      />

      {rows === null ? (
        <Card padding="lg" className="text-center text-sm font-semibold text-text2">Loading your progress…</Card>
      ) : (
        <>
          {/* Overall summary */}
          <Card glow padding="lg" className="flex flex-col items-center gap-6 sm:flex-row">
            <ProgressRing value={totals.percent} size={96} />
            <div className="flex-1 text-center sm:text-left">
              <div className="font-display text-[28px] font-extrabold leading-none tracking-tight text-text">
                {totals.percent}% complete
              </div>
              <p className="mt-2 text-[13px] font-semibold text-text2">
                {totals.lessons} of {totals.totalLessons} lessons finished across {courseCount} series.
              </p>
            </div>
          </Card>

          {/* KPI strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatCard icon={BookOpen} value={`${totals.started}/${courseCount}`} label="Series started" tone="cyan" />
            <StatCard icon={CheckCircle2} value={totals.lessons} label="Lessons completed" tone="teal" />
            <StatCard icon={GraduationCap} value={totals.quizzes} label="Quizzes passed" tone="violet" />
            <StatCard icon={TrendingUp} value={`${totals.percent}%`} label="Overall progress" tone="amber" />
            <StatCard icon={AlertOctagon} value={overdueLessons} label="Overdue lessons" tone="rose" />
          </div>

          {/* Deadlines needing attention */}
          {nextDeadlines.length > 0 && (
            <Card padding="none" className="overflow-hidden">
              <div className="flex items-center gap-2.5 border-b border-border px-5 py-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-cin bg-rose/10 text-rose"><Clock size={16} /></span>
                <h2 className="font-display text-[15px] font-extrabold text-text">Upcoming deadlines</h2>
                <span className="ml-auto text-[12px] font-bold text-text3">
                  {overdue.length > 0 && <span className="text-rose">{overdueLessons} overdue</span>}
                  {overdue.length > 0 && dueSoon.length > 0 && ' · '}
                  {dueSoon.length > 0 && <span className="text-amber">{dueSoon.length} due soon</span>}
                </span>
              </div>
              <ul>
                {nextDeadlines.map((d, idx) => (
                  <li key={d.id} className={idx < nextDeadlines.length - 1 ? 'border-b border-border' : ''}>
                    <Link
                      href={`/dashboard/employee/series/${d.courseSlug}`}
                      className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-cyan-dimmer"
                    >
                      <span className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-cin border border-border2',
                        d.type === 'overdue' ? 'bg-rose/10 text-rose' : 'bg-amber/10 text-amber',
                      )}>
                        <Clock size={15} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-bold text-text">{d.sectionTitle}</div>
                        <div className="truncate text-[11.5px] font-semibold text-text3">{d.courseTitle}</div>
                      </div>
                      <Badge tone={d.type === 'overdue' ? 'rose' : 'amber'}>
                        {d.type === 'overdue' ? `${-d.daysUntilDeadline}d overdue` : d.daysUntilDeadline === 0 ? 'Due today' : `Due in ${d.daysUntilDeadline}d`}
                      </Badge>
                      <ChevronRight size={15} className="hidden shrink-0 text-text3 sm:block" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Quiz performance */}
          {quizRows.length > 0 && (
            <div className="space-y-3">
              <h2 className="font-display text-[15px] font-extrabold text-text">Quiz performance</h2>
              <Card padding="none" className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-cyan/[0.02]">
                        {['Quiz', 'Series', 'Best score', 'Attempts', 'Status'].map((h, i) => (
                          <th key={h} className={cn('px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3', i === 3 && 'text-right')}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {needsAttentionQuizzes.map((q, idx) => (
                        <tr key={q.quizId} className={idx < needsAttentionQuizzes.length - 1 ? 'border-b border-border' : ''}>
                          <td className="px-5 py-3.5 text-[13px] font-bold text-text">{q.quizTitle}</td>
                          <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text3">{q.courseTitle}</td>
                          <td className="px-5 py-3.5">
                            {q.bestScore === null ? (
                              <span className="text-[12px] font-semibold text-text3">—</span>
                            ) : (
                              <div className="flex w-32 items-center gap-2.5">
                                <ProgressBar value={q.bestScore} className="flex-1" />
                                <span className={cn('w-9 text-right text-[12px] font-bold tabular-nums', q.passed ? 'text-teal' : 'text-rose')}>{q.bestScore}%</span>
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{q.attempts || '—'}</td>
                          <td className="px-5 py-3.5">
                            {q.passed
                              ? <Badge tone="teal"><CheckCircle2 size={11} /> Passed</Badge>
                              : q.attempts > 0
                                ? <Badge tone="rose"><RotateCcw size={11} /> Needs retry</Badge>
                                : <Badge tone="neutral">Not attempted</Badge>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* Per-course cards */}
          <div className="space-y-3">
            <h2 className="font-display text-[15px] font-extrabold text-text">By series</h2>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {rows.map((row) => <CourseProgressCard key={row.slug} row={row} />)}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// A series that hasn't opened for this employee yet (E2): no "Start" button, just why.
const LOCKED_META: { tone: BadgeTone; label: string } = { tone: 'neutral', label: 'Locked' };

const STATUS_META: Record<CourseProgress['status'], { tone: BadgeTone; label: string }> = {
  completed: { tone: 'teal', label: 'Completed' },
  'in-progress': { tone: 'cyan', label: 'In progress' },
  'not-started': { tone: 'neutral', label: 'Not started' },
};

function CourseProgressCard({ row }: { row: CourseProgress }) {
  const Icon = getCourseIcon(row.slug);
  const meta = row.lockedReason ? LOCKED_META : STATUS_META[row.status];
  const cta = row.status === 'completed' ? 'Review' : row.status === 'not-started' ? 'Start' : 'Continue';

  return (
    <Link href={`/dashboard/employee/series/${row.slug}`} className="block">
      <Card interactive padding="md" className="group flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan shadow-glow">
            <Icon size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-base font-extrabold text-text">{row.title}</div>
            <div className="truncate text-[12px] font-semibold text-text3">{row.level}</div>
          </div>
          <Badge tone={meta.tone}>{meta.label}</Badge>
          <ChevronRight size={16} className="mt-0.5 shrink-0 text-text3 transition-colors group-hover:text-cyan" />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold">
            <span className="text-text3">{row.completedLessons} / {row.totalLessons} lessons</span>
            <span className="text-cyan glow-text-cyan">{row.percent}%</span>
          </div>
          <ProgressBar value={row.percent} />
        </div>

        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-text3">
            <Award size={13} className="text-violet" />
            {row.passedQuizzes} / {row.totalQuizzes} quizzes passed
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-extrabold text-cyan">
            {row.lockedReason
              ? <span className="inline-flex items-center gap-1.5 text-text3"><Lock size={13} />{row.lockedReason}</span>
              : <>{row.status === 'completed' ? <PlayCircle size={14} /> : <ArrowRight size={14} />}{cta}</>}
          </span>
        </div>
      </Card>
    </Link>
  );
}
