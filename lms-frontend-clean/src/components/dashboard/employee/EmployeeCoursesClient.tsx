'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  Lock, AlertOctagon, Award, ArrowRight, BookOpen, CheckCircle2, ChevronRight, Clock, PlayCircle, Search,
} from 'lucide-react';

import { Badge, Card, Input, PageHeader, ProgressBar, Select, StatCard, type BadgeTone } from '@/components/ui';
import { summarizeEmployeeCourse, type Course, type EmployeeCourseProgress } from '@/data/courses';
import { getCourseIcon } from '@/data/courseIcons';
import { overdueLessonCount, type DeadlineAlert } from '@/data/notifications';
import { courseApi, notificationApi, progressApi, quizApi, scheduleApi } from '@/lib/services';
import { courseStartFor } from '@/components/dashboard/employee/lessonFlow';
import { cn } from '@/lib/utils';

interface Row extends EmployeeCourseProgress {
  overdueCount: number;
  nextDueLabel?: string;
  nextDueTone?: 'rose' | 'amber';
}

type StatusFilter = 'all' | EmployeeCourseProgress['status'];
type SortKey = 'phase' | 'priority' | 'progress' | 'title';

// A series that hasn't opened for this employee yet (E2): no "Start" button, just why.
const LOCKED_META: { tone: BadgeTone; label: string } = { tone: 'neutral', label: 'Locked' };

const STATUS_META: Record<Row['status'], { tone: BadgeTone; label: string }> = {
  completed: { tone: 'teal', label: 'Completed' },
  'in-progress': { tone: 'cyan', label: 'In progress' },
  'not-started': { tone: 'neutral', label: 'Not started' },
};

/** `courses` is only the initial catalog for the first paint; real per-employee
 * completion, quiz results and deadlines are fetched from the backend below. */
export function EmployeeCoursesClient({ courses: initialCourses }: { courses: Course[] }) {
  const { data: session } = useSession();
  const userId = session?.user?.id ?? '';
  const [rows, setRows] = useState<Row[] | null>(null);
  const [courseCount, setCourseCount] = useState(initialCourses.length);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortKey>('phase');

  useEffect(() => {
    if (!userId) return;
    let active = true;
    (async () => {
      const [courses, schedule] = await Promise.all([
        courseApi.list(),
        scheduleApi.getForEmployee(userId).catch(() => null),
      ]);
      if (!active) return;
      setCourseCount(courses.length);

      const [perCourse, alerts] = await Promise.all([
        Promise.all(courses.map(async (course) => {
          const [progress, quizzes] = await Promise.all([
            progressApi.getForUserCourse(userId, course.slug),
            quizApi.listForCourse(course.slug),
          ]);
          return summarizeEmployeeCourse(course, progress, quizzes, courseStartFor(course, schedule));
        })),
        notificationApi.listAlerts().catch(() => [] as DeadlineAlert[]),
      ]);
      if (!active) return;

      const alertsByCourse = new Map<string, DeadlineAlert[]>();
      alerts.forEach((a) => {
        const list = alertsByCourse.get(a.courseSlug) ?? [];
        list.push(a);
        alertsByCourse.set(a.courseSlug, list);
      });

      const built: Row[] = perCourse.map((summary) => {
        const courseAlerts = alertsByCourse.get(summary.slug) ?? [];
        const overdue = courseAlerts.filter((a) => a.type === 'overdue');
        const dueSoon = courseAlerts.filter((a) => a.type === 'due-soon');
        let nextDueLabel: string | undefined;
        let nextDueTone: 'rose' | 'amber' | undefined;
        if (overdue.length > 0) {
          const worst = overdue.reduce((a, b) => (a.daysUntilDeadline < b.daysUntilDeadline ? a : b));
          nextDueLabel = `${-worst.daysUntilDeadline}d overdue · ${worst.sectionTitle}`;
          nextDueTone = 'rose';
        } else if (dueSoon.length > 0) {
          const next = dueSoon.reduce((a, b) => (a.daysUntilDeadline < b.daysUntilDeadline ? a : b));
          nextDueLabel = `${next.daysUntilDeadline === 0 ? 'Due today' : `Due in ${next.daysUntilDeadline}d`} · ${next.sectionTitle}`;
          nextDueTone = 'amber';
        }
        return { ...summary, overdueCount: overdueLessonCount(overdue), nextDueLabel, nextDueTone };
      });
      setRows(built);
    })();
    return () => { active = false; };
  }, [userId]);

  const totals = useMemo(() => {
    if (!rows) return { inProgress: 0, completed: 0, overdue: 0 };
    return {
      inProgress: rows.filter((r) => r.status === 'in-progress').length,
      completed: rows.filter((r) => r.status === 'completed').length,
      overdue: rows.reduce((a, r) => a + r.overdueCount, 0),
    };
  }, [rows]);

  const visible = useMemo(() => {
    if (!rows) return [];
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) =>
      (!q || r.title.toLowerCase().includes(q) || r.level.toLowerCase().includes(q))
      && (status === 'all' || r.status === status));
    return [...list].sort((a, b) => {
      if (sort === 'phase') return a.phase - b.phase;
      if (sort === 'title') return a.title.localeCompare(b.title);
      if (sort === 'progress') return b.percent - a.percent;
      // "Needs attention first": most overdue, then in-progress, then curriculum order.
      if (a.overdueCount !== b.overdueCount) return b.overdueCount - a.overdueCount;
      if ((a.status === 'in-progress') !== (b.status === 'in-progress')) return a.status === 'in-progress' ? -1 : 1;
      return a.phase - b.phase;
    });
  }, [rows, search, status, sort]);

  return (
    <div className="space-y-6 py-1">
      <PageHeader title="My Series" subtitle="Every series assigned to you — jump back in where you left off." />

      {rows === null ? (
        <Card padding="lg" className="text-center text-sm font-semibold text-text2">Loading your series…</Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={BookOpen} value={courseCount} label="Assigned series" tone="cyan" />
            <StatCard icon={PlayCircle} value={totals.inProgress} label="In progress" tone="violet" />
            <StatCard icon={CheckCircle2} value={totals.completed} label="Completed" tone="teal" />
            <StatCard icon={AlertOctagon} value={totals.overdue} label="Overdue lessons" tone="rose" />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex-1">
              <Input icon={Search} placeholder="Search series…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search series" />
            </div>
            <Select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className="sm:w-48" aria-label="Filter by status">
              <option value="all">All statuses</option>
              <option value="in-progress">In progress</option>
              <option value="not-started">Not started</option>
              <option value="completed">Completed</option>
            </Select>
            <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="sm:w-52" aria-label="Sort series">
              <option value="phase">Curriculum order</option>
              <option value="priority">Needs attention first</option>
              <option value="progress">Highest progress</option>
              <option value="title">Title A–Z</option>
            </Select>
          </div>

          {visible.length === 0 ? (
            <Card padding="lg" className="flex flex-col items-center gap-3 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan"><BookOpen size={24} /></div>
              {courseCount === 0 ? (
                <>
                  <p className="font-display text-lg font-extrabold text-text">No series assigned yet</p>
                  <p className="text-[13px] font-medium text-text2">Your series will appear here once your company&apos;s training starts.</p>
                </>
              ) : (
                <>
                  <p className="font-display text-lg font-extrabold text-text">No series match</p>
                  <p className="text-[13px] font-medium text-text2">Try a different search or status filter.</p>
                </>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {visible.map((row) => <CourseCard key={row.slug} row={row} />)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CourseCard({ row }: { row: Row }) {
  const Icon = getCourseIcon(row.slug);
  const meta = row.lockedReason ? LOCKED_META : STATUS_META[row.status];
  const cta = row.status === 'completed' ? 'Review' : row.status === 'not-started' ? 'Start series' : 'Continue';

  return (
    <Link href={`/dashboard/employee/series/${row.slug}`} className="block">
      <Card interactive padding="md" className="group flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan shadow-glow">
            <Icon size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral">Phase {row.phase}</Badge>
              <Badge tone={meta.tone}>{meta.label}</Badge>
            </div>
            <div className="mt-1.5 truncate font-display text-base font-extrabold text-text">{row.title}</div>
            <div className="truncate text-[12px] font-semibold text-text3">{row.level}</div>
          </div>
          <ChevronRight size={16} className="mt-1 shrink-0 text-text3 transition-colors group-hover:text-cyan" />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold">
            <span className="text-text3">{row.completedLessons} / {row.totalLessons} lessons</span>
            <span className="text-cyan glow-text-cyan">{row.percent}%</span>
          </div>
          <ProgressBar value={row.percent} />
        </div>

        {row.nextDueLabel && (
          <div className={cn('flex items-center gap-1.5 text-[12px] font-bold', row.nextDueTone === 'rose' ? 'text-rose' : 'text-amber')}>
            <Clock size={13} className="shrink-0" /> <span className="truncate">{row.nextDueLabel}</span>
          </div>
        )}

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
