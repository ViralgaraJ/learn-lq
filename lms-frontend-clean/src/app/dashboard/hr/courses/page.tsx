import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertOctagon, BookOpen, CheckCircle2, ChevronRight, TrendingUp } from 'lucide-react';

import { Badge, Card, PageHeader, SectionStatusBadge, StatCard, type BadgeTone } from '@/components/ui';
import { buildSectionViews, type Course, type SectionView } from '@/data/courses';
import { getCourseIcon } from '@/data/courseIcons';
import { rollupCourse, type EmployeeRecord } from '@/data/employees';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Course Schedule' };

export default async function HRCoursesPage() {
  const [courses, employees] = await Promise.all([
    serverGet<Course[]>('/courses'),
    serverGet<EmployeeRecord[]>('/employees'),
  ]);

  const rollups = courses.map((course) => rollupCourse(course, employees, courses));
  const totalAtRisk = rollups.reduce((n, r) => n + r.atRiskCount, 0);
  const avgCompletion = rollups.length === 0 ? 0 : Math.round(rollups.reduce((n, r) => n + r.averagePercent, 0) / rollups.length);
  const coursesOnTrack = rollups.filter((r) => r.atRiskCount === 0).length;

  return (
    <div className="space-y-5 py-1">
      <PageHeader
        title="Course Schedule"
        subtitle="Drip-release timelines, deadlines, and team completion for every course assigned to your company."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={BookOpen} tone="cyan" value={courses.length} label="Assigned courses" hint={`${coursesOnTrack} on track`} />
        <StatCard icon={TrendingUp} tone="violet" value={`${avgCompletion}%`} label="Avg completion" hint="Across all courses" />
        <StatCard icon={AlertOctagon} tone="rose" value={totalAtRisk} label="At-risk employees" hint={totalAtRisk ? 'Behind on a course' : 'Nobody is behind'} />
        <StatCard icon={CheckCircle2} tone="teal" value={coursesOnTrack} label="Courses on track" hint={`of ${courses.length} total`} />
      </div>

      <ul className="space-y-4">
        {courses.map((course, idx) => {
          const views = buildSectionViews(course);
          const rollup = rollups[idx];
          const Icon = getCourseIcon(course.slug);
          const status: { tone: BadgeTone; label: string } =
            rollup.atRiskCount > 0 ? { tone: 'rose', label: `${rollup.atRiskCount} at risk` }
              : rollup.enrolled > 0 && rollup.completed === rollup.enrolled ? { tone: 'amber', label: 'All complete' }
                : { tone: 'teal', label: 'On track' };
          return (
            <li key={course.slug}>
              <Card padding="none">
                <Link
                  href={`/dashboard/hr/courses/${course.slug}`}
                  className="flex items-center gap-4 rounded-t-cin-lg p-5 transition-colors hover:bg-cyan-dimmer"
                >
                  <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan">
                    <Icon size={20} strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-0.5 flex items-center gap-3">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-text3">Phase {course.phase}</span>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </div>
                    <span className="font-display text-lg font-extrabold text-text">{course.title}</span>
                  </div>
                  <div className="text-right text-[12px] font-bold text-text2">
                    <div className="font-display text-[20px] font-extrabold text-text">{rollup.averagePercent}%</div>
                    <div>avg · {rollup.completed}/{rollup.enrolled} done</div>
                  </div>
                  <ChevronRight size={18} className="shrink-0 text-text3" />
                </Link>

                <div className="px-5 pb-5">
                  <ScheduleTimeline views={views} />
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ScheduleTimeline({ views }: { views: SectionView[] }) {
  return (
    <div className="rounded-cin border border-border bg-cyan-dimmer p-4">
      <div className="mb-3 flex items-center justify-between text-[10.5px] font-extrabold uppercase tracking-wider text-text3">
        <span>Section</span>
        <span>Unlocks → Deadline</span>
      </div>
      <ul className="space-y-2">
        {views.map((view) => (
          <li key={view.id} className="grid grid-cols-[1fr_auto] items-center gap-3 sm:grid-cols-[1fr_auto_auto]">
            <span className="truncate text-[12.5px] font-semibold text-text2">{view.id}. {view.title}</span>
            <span className="hidden text-[11.5px] font-semibold tabular-nums text-text3 sm:inline">
              {formatShortDate(view.unlockAt)} → {formatShortDate(view.deadlineAt)}
            </span>
            <SectionStatusBadge timing={view} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
