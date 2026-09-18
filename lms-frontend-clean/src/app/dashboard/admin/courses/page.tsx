import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';

import { Badge, Card, PageHeader, type BadgeTone } from '@/components/ui';
import { summarizeCourseStatus, type Course } from '@/data/courses';
import { getCourseIcon } from '@/data/courseIcons';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Courses' };

const BADGE_TONE: Record<string, BadgeTone> = {
  complete: 'teal', overdue: 'rose', 'due-soon': 'amber', 'on-track': 'cyan', locked: 'neutral',
};

export default async function AdminCoursesPage() {
  const courses = await serverGet<Course[]>('/courses');
  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Courses"
        subtitle="Manage course details, lecturers, and the drip-release schedule."
        actions={
          <Link href="/dashboard/admin/courses/new"
            className="inline-flex h-11 items-center gap-2 rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-6 font-display font-bold text-white shadow-glow transition-all hover:from-cyan/90 hover:to-violet/90 hover:shadow-glow-lg">
            <Plus size={18} />
            New course
          </Link>
        }
      />

      <Card padding="none">
        <ul>
          {courses.map((course, idx) => {
            const Icon = getCourseIcon(course.slug);
            const summary = summarizeCourseStatus(course);
            return (
              <li key={course.slug} className={idx < courses.length - 1 ? 'border-b border-border' : ''}>
                <Link href={`/dashboard/admin/courses/${course.slug}`} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-cyan-dimmer">
                  <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan">
                    <Icon size={19} strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-text3">Phase {course.phase}</span>
                      <Badge tone={BADGE_TONE[summary.badge] ?? 'neutral'}>{summary.label}</Badge>
                    </div>
                    <div className="truncate font-display text-base font-extrabold text-text">{course.title}</div>
                    <div className="truncate text-[12px] font-semibold text-text3">{course.subtitle}</div>
                  </div>
                  <div className="hidden flex-shrink-0 text-right sm:block">
                    <div className="text-[12px] font-bold text-text2">{course.sections.length} topics · {course.totalDuration}</div>
                    <div className="mt-0.5 text-[11.5px] font-semibold text-text3">{course.schedule.videosPerRelease}/release · every {course.schedule.releaseIntervalDays}d</div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
