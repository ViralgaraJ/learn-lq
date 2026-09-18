import type { Metadata } from 'next';
import Link from 'next/link';

import { Badge, Card, PageHeader, SectionStatusBadge, type BadgeTone } from '@/components/ui';
import { buildSectionViews, summarizeCourseStatus, type Course, type SectionView } from '@/data/courses';
import { getCourseIcon } from '@/data/courseIcons';
import { rollupCourse, type EmployeeRecord } from '@/data/employees';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Course Schedule' };

const BADGE_TONE: Record<string, BadgeTone> = {
  complete: 'teal', overdue: 'rose', 'due-soon': 'amber', 'on-track': 'cyan', locked: 'neutral',
};

export default async function HRCoursesPage() {
  const [courses, employees] = await Promise.all([
    serverGet<Course[]>('/courses'),
    serverGet<EmployeeRecord[]>('/employees'),
  ]);
  return (
    <div className="space-y-5 py-1">
      <PageHeader
        title="Course Schedule"
        subtitle="Drip-release timelines, deadlines, and team completion for every course."
      />

      <ul className="space-y-4">
        {courses.map((course) => {
          const views = buildSectionViews(course);
          const rollup = rollupCourse(course, employees, courses);
          const summary = summarizeCourseStatus(course);
          const Icon = getCourseIcon(course.slug);
          return (
            <li key={course.slug}>
              <Card padding="lg" className="space-y-4">
                <div className="flex items-center gap-4">
                  <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan">
                    <Icon size={20} strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-0.5 flex items-center gap-3">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-text3">Phase {course.phase}</span>
                      <Badge tone={BADGE_TONE[summary.badge] ?? 'neutral'}>{summary.label}</Badge>
                    </div>
                    <Link href={`/dashboard/hr/courses/${course.slug}`} className="font-display text-lg font-extrabold text-text transition-colors hover:text-cyan">
                      {course.title}
                    </Link>
                  </div>
                  <div className="text-right text-[12px] font-bold text-text2">
                    <div className="font-display text-[20px] font-extrabold text-text">{rollup.averagePercent}%</div>
                    <div>avg · {rollup.completed}/{rollup.enrolled} done</div>
                    {rollup.atRiskCount > 0 && (
                      <span className="mt-1 inline-block rounded-cin bg-rose/20 px-2 py-1 text-[10px] font-bold text-rose">{rollup.atRiskCount} at risk</span>
                    )}
                  </div>
                </div>

                <ScheduleTimeline views={views} />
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
