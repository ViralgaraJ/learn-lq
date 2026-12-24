import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ChevronRight } from 'lucide-react';

import { LessonTeamTimeline } from '@/components/dashboard/hr/LessonTeamTimeline';
import { WatchLessonButton } from '@/components/dashboard/shared/LessonVideoReview';
import { PresenterAvatar } from '@/components/dashboard/shared/PresenterAvatar';
import { Avatar, Badge, Card, ProgressBar, type BadgeTone } from '@/components/ui';
import type { Course } from '@/data/courses';
import { getCourseIcon } from '@/data/courseIcons';
import type { CourseTeamDetail } from '@/data/analytics';
import type { Presenter } from '@/data/presenters';
import { serverGetOrNull } from '@/lib/server/api';
import { BreadcrumbLabel } from '@/components/layout/BreadcrumbLabel';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const params = await props.params;
  const course = await serverGetOrNull<Course>(`/courses/${params.slug}`);
  return { title: course ? `HR · ${course.title}` : 'Series' };
}

/** People listed in the team panel: the least progress first. */
const TEAM_LIMIT = 100;

const PACE: Record<string, { label: string; tone: BadgeTone }> = {
  'on-pace': { label: 'On pace', tone: 'teal' },
  'behind': { label: 'Behind', tone: 'rose' },
  'complete': { label: 'Complete', tone: 'amber' },
  'not-started': { label: 'Not started', tone: 'neutral' },
  'locked': { label: 'Locked', tone: 'neutral' },
};

export default async function HRCourseDetailPage(props: PageProps) {
  const params = await props.params;
  const [course, detail, allPresenters] = await Promise.all([
    serverGetOrNull<Course>(`/courses/${params.slug}`),
    serverGetOrNull<CourseTeamDetail>(`/analytics/courses/${params.slug}?teamLimit=${TEAM_LIMIT}`),
    serverGetOrNull<Presenter[]>('/presenters'),
  ]);
  if (!course || !detail) notFound();
  const presenters = course.presenterIds
    .map((id) => allPresenters?.find((p) => p.id === id))
    .filter((p): p is Presenter => !!p);

  const rollup = detail.course;
  const lessons = rollup.lessons;
  const status: { tone: BadgeTone; label: string } =
    rollup.atRisk > 0 ? { tone: 'rose', label: `${rollup.atRisk} at risk` }
      : rollup.enrolled > 0 && rollup.completed === rollup.enrolled ? { tone: 'amber', label: 'All complete' }
        : { tone: 'teal', label: 'On track' };
  const Icon = getCourseIcon(course.slug);


  return (
    <div className="space-y-5 py-1">
      <BreadcrumbLabel text={course.title} />
      <Link href="/dashboard/hr/series" className="inline-flex items-center gap-2 text-[12.5px] font-bold text-cyan hover:underline">
        <ArrowLeft size={13} />
        Back to series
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
            <strong className="text-cyan">{course.schedule.releaseIntervalDays} days</strong>, starting{' '}
            {course.phase === 1 ? 'on each employee’s program start date' : 'on the day each employee finishes the previous series'}.
          </p>
        </div>
        <div className="text-right">
          <div className="font-display text-[32px] font-extrabold leading-none text-text">{rollup.averagePercent}%</div>
          <div className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-text3">team avg</div>
        </div>
      </Card>

      {presenters.length > 0 && (
        <Card padding="md">
          <h2 className="mb-3 text-[11px] font-extrabold uppercase tracking-wider text-text3">Presented by</h2>
          <ul className="flex flex-wrap gap-x-6 gap-y-3">
            {presenters.map((p) => (
              <li key={p.id} className="flex min-w-0 items-center gap-3">
                <PresenterAvatar presenter={p} size="md" />
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-bold text-text">{p.name}</div>
                  <div className="truncate text-[12px] font-semibold text-text3">{p.title}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Enrolled" value={rollup.enrolled} color="text-text" />
        <Stat label="Completed" value={rollup.completed} color="text-teal" />
        <Stat label="In progress" value={rollup.inProgress} color="text-amber" />
        <Stat label="At risk" value={rollup.atRisk} color="text-rose" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card padding="none">
          <div className="border-b border-border px-5 py-4">
            <h2 className="font-display text-[15px] font-extrabold text-text">Lessons</h2>
          </div>
          <LessonTeamTimeline rows={lessons} className="px-5 py-4" />
        </Card>

        <Card padding="none">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-4">
            <h2 className="font-display text-[15px] font-extrabold text-text">Team progress</h2>
            <span className="text-[12px] font-bold text-text3">
              {detail.teamTotal > detail.team.length
                ? `Least progress first · ${detail.team.length} of ${detail.teamTotal.toLocaleString()}`
                : 'Least progress first'}
            </span>
          </div>
          <ul>
            {detail.team.map((m, idx) => {
              const pace = PACE[m.pace] ?? PACE['on-pace'];
              return (
                <li key={m.id} className={idx < detail.team.length - 1 ? 'border-b border-border' : ''}>
                  <Link href={`/dashboard/hr/employees/${m.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-cyan-dimmer">
                    <Avatar name={m.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-bold text-text">{m.name}</div>
                      <ProgressBar value={m.percent} className="mt-1.5" />
                    </div>
                    <div className="w-[44px] text-right">
                      <div className="font-display text-[14px] font-extrabold text-text">{m.percent}%</div>
                    </div>
                    <Badge tone={pace.tone} className="min-w-[78px] shrink-0 justify-center whitespace-nowrap">{pace.label}</Badge>
                    <ChevronRight size={14} className="text-text3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {/* Watch the lessons your team takes. Not recorded; no fast-forward for HR. */}
      <Card padding="none">
        <div className="border-b border-border px-5 py-4">
          <h2 className="font-display text-[15px] font-extrabold text-text">Lesson videos</h2>
          <p className="mt-0.5 text-[12px] font-semibold text-text3">
            Watch what your team is learning. It doesn’t count as training, and fast-forward is off.
          </p>
        </div>
        <ul>
          {course.sections.map((s, idx) => (
            <li
              key={s.id}
              className={`flex items-center gap-3 px-5 py-3 ${idx < course.sections.length - 1 ? 'border-b border-border' : ''}`}
            >
              <span className="w-6 font-display text-[11px] font-extrabold text-text3">{s.id}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-text2">{s.title}</span>
              {s.duration && <span className="hidden text-[11.5px] font-semibold text-text3 sm:inline">{s.duration}</span>}
              <WatchLessonButton courseSlug={course.slug} lesson={{ id: s.id, title: s.title }} />
            </li>
          ))}
        </ul>
      </Card>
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
