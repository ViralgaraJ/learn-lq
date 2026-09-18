'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  ArrowRight, Award, BookOpen, CheckCircle2, GraduationCap, PlayCircle, TrendingUp,
} from 'lucide-react';

import { Badge, Card, PageHeader, ProgressBar, ProgressRing, StatCard } from '@/components/ui';
import type { Course } from '@/data/courses';
import type { CourseUserProgress, QuizDef } from '@/data/quizzes';
import { getCourseIcon } from '@/data/courseIcons';
import { courseApi, progressApi, quizApi } from '@/lib/services';

interface CourseProgress {
  slug: string;
  title: string;
  subtitle: string;
  level: string;
  totalLessons: number;
  completedLessons: number;
  totalQuizzes: number;
  passedQuizzes: number;
  percent: number;
  status: 'completed' | 'in-progress' | 'not-started';
}

function computeCourse(
  course: Course,
  progress: CourseUserProgress,
  quizzes: QuizDef[],
): CourseProgress {
  const quizBySection: Record<number, QuizDef> = {};
  for (const q of quizzes) quizBySection[q.sectionId] = q;

  let completedLessons = 0;
  for (const section of course.sections) {
    const videoDone = !!progress.videoCompleted[section.id];
    const quiz = quizBySection[section.id];
    const quizPassed = quiz ? !!progress.quizPassed[quiz.id] : true;
    if (videoDone && quizPassed) completedLessons++;
  }

  const totalLessons = course.sections.length;
  const passedQuizzes = quizzes.filter((q) => progress.quizPassed[q.id]).length;
  const percent = totalLessons === 0 ? 0 : Math.round((completedLessons / totalLessons) * 100);
  const status: CourseProgress['status'] =
    completedLessons === 0 ? 'not-started' : completedLessons === totalLessons ? 'completed' : 'in-progress';

  return {
    slug: course.slug,
    title: course.title,
    subtitle: course.subtitle,
    level: course.level,
    totalLessons,
    completedLessons,
    totalQuizzes: quizzes.length,
    passedQuizzes,
    percent,
    status,
  };
}

export function EmployeeProgressClient() {
  const { data: session } = useSession();
  const userId = session?.user?.id ?? '';
  const [rows, setRows] = useState<CourseProgress[] | null>(null);
  const [courseCount, setCourseCount] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    (async () => {
      const courses = await courseApi.list();
      if (!active) return;
      setCourseCount(courses.length);
      const result = await Promise.all(
        courses.map(async (course) => {
          const [progress, quizzes] = await Promise.all([
            progressApi.getForUserCourse(userId, course.slug),
            quizApi.listForCourse(course.slug),
          ]);
          return computeCourse(course, progress, quizzes);
        }),
      );
      if (active) setRows(result);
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

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="My Progress"
        subtitle="Your completion across every enrolled course — lessons finished, quizzes passed, and what's next."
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
                {totals.lessons} of {totals.totalLessons} lessons finished across {courseCount} courses.
              </p>
            </div>
          </Card>

          {/* KPI strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={BookOpen} value={`${totals.started}/${courseCount}`} label="Courses started" tone="cyan" />
            <StatCard icon={CheckCircle2} value={totals.lessons} label="Lessons completed" tone="teal" />
            <StatCard icon={GraduationCap} value={totals.quizzes} label="Quizzes passed" tone="violet" />
            <StatCard icon={TrendingUp} value={`${totals.percent}%`} label="Overall progress" tone="amber" />
          </div>

          {/* Per-course cards */}
          <div className="space-y-3">
            <h2 className="font-display text-[15px] font-extrabold text-text">By course</h2>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {rows.map((row) => <CourseProgressCard key={row.slug} row={row} />)}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const STATUS_META: Record<CourseProgress['status'], { tone: 'teal' | 'cyan' | 'neutral'; label: string }> = {
  completed: { tone: 'teal', label: 'Completed' },
  'in-progress': { tone: 'cyan', label: 'In progress' },
  'not-started': { tone: 'neutral', label: 'Not started' },
};

function CourseProgressCard({ row }: { row: CourseProgress }) {
  const Icon = getCourseIcon(row.slug);
  const meta = STATUS_META[row.status];
  const cta = row.status === 'completed' ? 'Review' : row.status === 'not-started' ? 'Start' : 'Continue';

  return (
    <Card padding="md" className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan shadow-glow">
          <Icon size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-base font-extrabold text-text">{row.title}</div>
          <div className="truncate text-[12px] font-semibold text-text3">{row.level}</div>
        </div>
        <Badge tone={meta.tone}>{meta.label}</Badge>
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
        <Link
          href={`/dashboard/employee/courses/${row.slug}`}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-extrabold text-cyan hover:underline"
        >
          {row.status === 'completed' ? <PlayCircle size={14} /> : <ArrowRight size={14} />}
          {cta}
        </Link>
      </div>
    </Card>
  );
}
