import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ChevronRight } from 'lucide-react';

import { Avatar, Badge, Card, ProgressBar, SectionStatusBadge, type BadgeTone } from '@/components/ui';
import { buildSectionViews, type Course } from '@/data/courses';
import { getCourseIcon } from '@/data/courseIcons';
import { summarizeEmployee, rollupCourse, type EmployeeRecord } from '@/data/employees';
import { serverGet, serverGetOrNull } from '@/lib/server/api';

interface PageProps {
  params: { slug: string };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const course = await serverGetOrNull<Course>(`/courses/${params.slug}`);
  return { title: course ? `HR · ${course.title}` : 'Course' };
}

const PACE: Record<string, { label: string; tone: BadgeTone }> = {
  'on-pace': { label: 'On pace', tone: 'teal' },
  'behind': { label: 'Behind', tone: 'rose' },
  'complete': { label: 'Complete', tone: 'amber' },
  'not-started': { label: 'Not started', tone: 'neutral' },
  'locked': { label: 'Locked', tone: 'neutral' },
};

export default async function HRCourseDetailPage({ params }: PageProps) {
  const [course, employees, courses] = await Promise.all([
    serverGetOrNull<Course>(`/courses/${params.slug}`),
    serverGet<EmployeeRecord[]>('/employees'),
    serverGet<Course[]>('/courses'),
  ]);
  if (!course) notFound();

  const views = buildSectionViews(course);
  const rollup = rollupCourse(course, employees, courses);
  const status: { tone: BadgeTone; label: string } =
    rollup.atRiskCount > 0 ? { tone: 'rose', label: `${rollup.atRiskCount} at risk` }
      : rollup.enrolled > 0 && rollup.completed === rollup.enrolled ? { tone: 'amber', label: 'All complete' }
        : { tone: 'teal', label: 'On track' };
  const Icon = getCourseIcon(course.slug);

  const employeeProgress = employees.map((employee) => summarizeEmployee(employee, courses))
    .map((s) => ({ summary: s, slot: s.perCourse.find((c) => c.courseSlug === course.slug)! }))
    .sort((a, b) => a.slot.percent - b.slot.percent);

  return (
    <div className="space-y-5 py-1">
      <Link href="/dashboard/hr/courses" className="inline-flex items-center gap-2 text-[12.5px] font-bold text-cyan hover:underline">
        <ArrowLeft size={13} />
        Back to courses
      </Link>

      <Card glow padding="lg" className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan">
          <Icon size={24} strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-text3">Phase {course.phase}</span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <h1 className="mt-1 font-display text-[24px] font-extrabold tracking-tight text-text">{course.title}</h1>
          <p className="mt-1 text-sm font-medium text-text2">
            Releases <strong className="text-cyan">{course.schedule.videosPerRelease}</strong> lessons every{' '}
            <strong className="text-cyan">{course.schedule.releaseIntervalDays} days</strong> from{' '}
            <strong className="text-cyan">{new Date(course.schedule.startDate).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</strong>.
          </p>
        </div>
        <div className="text-right">
          <div className="font-display text-[32px] font-extrabold leading-none text-text">{rollup.averagePercent}%</div>
          <div className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-text3">team avg</div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Enrolled" value={rollup.enrolled} color="text-text" />
        <Stat label="Completed" value={rollup.completed} color="text-teal" />
        <Stat label="In progress" value={rollup.inProgress} color="text-amber" />
        <Stat label="At risk" value={rollup.atRiskCount} color="text-rose" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card padding="none">
          <div className="border-b border-border px-5 py-4">
            <h2 className="font-display text-[15px] font-extrabold text-text">Section timeline</h2>
          </div>
          <ul className="space-y-2.5 px-5 py-3">
            {views.map((view) => (
              <li key={view.id} className="flex items-center gap-3 text-[12.5px]">
                <span className="w-6 font-display text-[11px] font-extrabold text-text3">{view.id}</span>
                <span className="flex-1 truncate font-semibold text-text2">{view.title}</span>
                <span className="hidden text-[11px] font-bold tabular-nums text-text3 sm:inline">
                  {formatShortDate(view.unlockAt)} → {formatShortDate(view.deadlineAt)}
                </span>
                <SectionStatusBadge timing={view} />
              </li>
            ))}
          </ul>
        </Card>

        <Card padding="none">
          <div className="border-b border-border px-5 py-4">
            <h2 className="font-display text-[15px] font-extrabold text-text">Team progress</h2>
          </div>
          <ul>
            {employeeProgress.map(({ summary: s, slot }, idx) => {
              const pace = PACE[slot.pace];
              return (
                <li key={s.employee.id} className={idx < employeeProgress.length - 1 ? 'border-b border-border' : ''}>
                  <Link href={`/dashboard/hr/employees/${s.employee.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-cyan-dimmer">
                    <Avatar name={s.employee.fullName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-bold text-text">{s.employee.fullName}</div>
                      <ProgressBar value={slot.percent} className="mt-1.5" />
                    </div>
                    <div className="w-[44px] text-right">
                      <div className="font-display text-[14px] font-extrabold text-text">{slot.percent}%</div>
                    </div>
                    <Badge tone={pace.tone} className="w-[78px] justify-center">{pace.label}</Badge>
                    <ChevronRight size={14} className="text-text3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <Card interactive padding="md">
      <div className={`font-display text-[28px] font-extrabold leading-none tracking-tight ${color}`}>{value}</div>
      <div className="mt-1.5 text-[12px] font-bold text-text3">{label}</div>
    </Card>
  );
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
