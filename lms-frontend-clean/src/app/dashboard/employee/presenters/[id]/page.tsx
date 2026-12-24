import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, AtSign, Globe, Linkedin, Twitter } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { PresenterAvatar } from '@/components/dashboard/shared/PresenterAvatar';
import { Badge, Card } from '@/components/ui';
import type { Course } from '@/data/courses';
import { getCourseIcon } from '@/data/courseIcons';
import type { Presenter, PresenterSocial } from '@/data/presenters';
import { serverGet, serverGetOrNull } from '@/lib/server/api';
import { BreadcrumbLabel } from '@/components/layout/BreadcrumbLabel';

interface PageProps {
  params: Promise<{ id: string }>;
}

const SOCIAL_ICON: Record<PresenterSocial['kind'], LucideIcon> = {
  linkedin: Linkedin,
  twitter: Twitter,
  website: Globe,
  email: AtSign,
};

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const params = await props.params;
  const presenter = await serverGetOrNull<Presenter>(`/presenters/${params.id}`);
  return { title: presenter ? presenter.name : 'Presenter' };
}

export default async function PresenterRoute(props: PageProps) {
  const params = await props.params;
  const presenter = await serverGetOrNull<Presenter>(`/presenters/${params.id}`);
  if (!presenter) notFound();

  const courses = await serverGet<Course[]>('/courses');
  const coursesTaught = courses.filter((course) => course.presenterIds.includes(presenter.id));

  return (
    <div className="mx-auto max-w-3xl space-y-5 py-1">
      <BreadcrumbLabel text={presenter.name} />
      <Link href="/dashboard/employee" className="inline-flex items-center gap-2 text-[12.5px] font-bold text-cyan hover:underline">
        <ArrowLeft size={13} />
        Back to my series
      </Link>

      <Card glow padding="lg" className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <PresenterAvatar presenter={presenter} size="lg" className="h-24 w-24 text-2xl" />
        <div className="min-w-0 text-center sm:text-left">
          <h1 className="font-display text-[28px] font-extrabold tracking-tight text-text">{presenter.name}</h1>
          <p className="mt-1 text-sm font-bold text-cyan">{presenter.title}</p>
        </div>
      </Card>

      {presenter.bio.trim() && (
        <Card padding="lg" className="space-y-3">
          <h2 className="font-display text-base font-extrabold text-text">About</h2>
          <p className="text-[14px] font-medium leading-relaxed text-text2">{presenter.bio}</p>
        </Card>
      )}

      {presenter.socials.length > 0 && (
        <Card padding="lg" className="space-y-3">
          <h2 className="font-display text-base font-extrabold text-text">Connect</h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {presenter.socials.map((social) => {
              const Icon = SOCIAL_ICON[social.kind];
              return (
                <li key={`${social.kind}-${social.href}`}>
                  <a
                    href={social.href}
                    target={social.kind === 'email' ? undefined : '_blank'}
                    rel={social.kind === 'email' ? undefined : 'noopener noreferrer'}
                    className="flex items-center gap-3 rounded-cin border border-border bg-cyan-dimmer px-4 py-3 text-[13px] font-bold text-text2 transition-all hover:border-border2 hover:text-text"
                  >
                    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-cin border border-border bg-cyan/10 text-cyan">
                      <Icon size={15} strokeWidth={2.2} />
                    </span>
                    <span className="truncate">{social.label || social.href.replace(/^(https?:\/\/(www\.)?|mailto:)/i, '')}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {coursesTaught.length > 0 && (
        <Card padding="lg" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-extrabold text-text">Teaches</h2>
            <Badge tone="cyan">{coursesTaught.length} series</Badge>
          </div>
          <ul className="space-y-2.5">
            {coursesTaught.map((course) => {
              const Icon = getCourseIcon(course.slug);
              return (
                <li key={course.slug}>
                  <Link href={`/dashboard/employee/series/${course.slug}`}
                    className="flex items-center gap-3 rounded-cin border border-border bg-cyan-dimmer px-4 py-3 transition-all hover:border-border2">
                    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-cin border border-border bg-cyan/10 text-cyan">
                      <Icon size={15} strokeWidth={2.2} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-bold text-text2">{course.title}</div>
                      <div className="mt-0.5 text-[11.5px] font-semibold text-text3">Phase {course.phase}{course.totalDuration ? ` · ${course.totalDuration}` : ''}</div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
