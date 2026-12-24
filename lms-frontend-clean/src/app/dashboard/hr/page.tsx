import type { Metadata } from 'next';
import Link from 'next/link';
import { getServerSession } from 'next-auth';
import {
  AlertOctagon, ArrowRight, BarChart3, BookOpen, CheckCircle2, ChevronRight, HelpCircle, Mail,
  UserPlus, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Avatar, Badge, Card, PageHeader, ProgressBar, StatCard } from '@/components/ui';
import { getCourseIcon } from '@/data/courseIcons';
import type { Course } from '@/data/courses';
import { DashboardSeats } from '@/components/dashboard/hr/DashboardSeats';
import { fetchAnalyticsBundle } from '@/lib/services/analytics';
import type { MySeats } from '@/lib/services';
import { serverGet, serverGetOrNull } from '@/lib/server/api';
import { authOptions } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { businessDateLabel, greeting } from '@/lib/businessTime';
import { isSeriesOpen, weakestOpenSeries } from '@/data/analytics';

export const metadata: Metadata = { title: 'HR Dashboard' };


function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

interface Attention {
  key: string;
  icon: LucideIcon;
  tone: 'amber' | 'rose' | 'cyan' | 'violet';
  title: string;
  detail: string;
  href: string;
  cta: string;
}

const ATTENTION_TONE: Record<Attention['tone'], string> = {
  amber: 'bg-amber/10 text-amber',
  rose: 'bg-rose/10 text-rose',
  cyan: 'bg-cyan/10 text-cyan',
  violet: 'bg-violet/10 text-violet',
};

export default async function HRDashboardPage() {
  const [session, me, courses, bundle, accessRequestCount, seats] = await Promise.all([
    getServerSession(authOptions),
    serverGetOrNull<{ companyName: string | null }>('/auth/me'),
    serverGet<Course[]>('/courses'),
    fetchAnalyticsBundle(serverGet),
    serverGetOrNull<{ count: number }>('/access-requests/count'),
    serverGetOrNull<MySeats>('/seats/mine'),
  ]);

  const { org, byCourse, byDepartment, overdue, atRisk } = bundle;
  const requests = accessRequestCount?.count ?? 0;
  const companyName = me?.companyName ?? 'your company';
  const firstName = session?.user?.name?.split(' ')[0] ?? 'there';
  const lessons = courses.reduce((n, c) => n + c.sections.length, 0);
  const today = businessDateLabel();

  // What needs a human decision today, computed from live data.
  const attention: Attention[] = [];
  if (requests > 0) attention.push({
    key: 'requests', icon: UserPlus, tone: 'amber',
    title: `${plural(requests, 'access request')} waiting`,
    detail: 'People asked to join your company.',
    href: '/dashboard/hr/employees?filter=requests', cta: 'Review',
  });
  if (org.atRisk > 0) attention.push({
    key: 'risk', icon: AlertOctagon, tone: 'rose',
    title: `${plural(org.atRisk, 'employee')} at risk`,
    detail: `${plural(org.overdueSections, 'overdue lesson')} across your team.`,
    href: '/dashboard/hr/analytics?focus=at-risk', cta: 'Investigate',
  });
  // Only series someone can already work on: a locked one is at 0% because nobody can start it (H2).
  const weakestCourse = weakestOpenSeries(byCourse);
  if (weakestCourse) attention.push({
    key: 'course', icon: BookOpen, tone: 'cyan',
    title: `${weakestCourse.title} needs attention`,
    detail: `Only ${weakestCourse.avg}% average completion so far.`,
    href: `/dashboard/hr/series/${weakestCourse.slug}`, cta: 'View series',
  });
  const weakestDept = [...byDepartment].filter((d) => d.headcount > 0 && d.atRisk > 0).sort((a, b) => b.atRisk - a.atRisk)[0];
  if (weakestDept) attention.push({
    key: 'department', icon: Users, tone: 'violet',
    title: `${weakestDept.department} trails at ${weakestDept.avg}%`,
    detail: `${plural(weakestDept.atRisk, 'employee')} at risk in this team.`,
    href: `/dashboard/hr/analytics?department=${encodeURIComponent(weakestDept.department)}&focus=at-risk`, cta: 'View breakdown',
  });

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title={`${greeting()}, ${firstName}`}
        subtitle={`${today} · ${companyName} · ${plural(org.totalEmployees, 'employee')}`}
        actions={
          <div className="flex gap-2">
            <Link
              href="/dashboard/hr/employees?action=add"
              className="inline-flex items-center gap-2 rounded-cin border border-border px-3.5 py-2 text-[13px] font-bold text-text2 transition-colors hover:bg-cyan-dimmer hover:text-text"
            >
              <UserPlus size={15} /> Add employee
            </Link>
            <Link
              href="/dashboard/hr/analytics"
              className="inline-flex items-center gap-2 rounded-cin border border-cyan/30 bg-cyan/10 px-3.5 py-2 text-[13px] font-bold text-cyan transition-colors hover:bg-cyan/15"
            >
              <BarChart3 size={15} /> Full analytics
            </Link>
          </div>
        }
      />

      {/* Employee seats: used and left, as on the Employees page */}
      {seats && <DashboardSeats initial={seats} />}

      {/* Needs attention */}
      <Card padding="none">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h3 className="font-display text-[15px] font-extrabold text-text">Needs attention</h3>
          {attention.length > 0 && <Badge tone="amber">{attention.length} open</Badge>}
        </div>
        {attention.length === 0 ? (
          <div className="flex items-center gap-3 px-5 py-5 text-[13px] font-semibold text-teal">
            <CheckCircle2 size={18} /> Everything looks healthy: no open requests, nobody at risk.
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border sm:flex-row sm:divide-x sm:divide-y-0">
            {attention.map(({ key, icon: Icon, tone, title, detail, href, cta }) => (
              <li key={key} className="sm:flex-1">
                <Link href={href} className="group flex h-full items-start gap-3 px-5 py-4 transition-colors hover:bg-cyan-dimmer">
                  <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-cin-lg', ATTENTION_TONE[tone])}>
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-bold text-text">{title}</span>
                    <span className="mt-0.5 block text-[12px] font-medium text-text3">{detail}</span>
                    <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-extrabold text-cyan">
                      {cta} <ArrowRight size={12} className="transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard icon={Users} tone="cyan" value={org.totalEmployees} label="Employees" hint={org.notActive ? `${org.onPace} on pace · ${org.notActive} not active` : `${org.onPace} on pace`} />
        <StatCard icon={BarChart3} tone="violet" value={`${org.avgProgress}%`} label="Avg progress" hint="Across all series" />
        <StatCard icon={AlertOctagon} tone="rose" value={org.atRisk} label="At-risk" hint={`${org.overdueSections} overdue lessons`} />
        <StatCard icon={CheckCircle2} tone="teal" value={org.completedAll} label="Completed all" hint="Finished every series" />
        <StatCard icon={BookOpen} tone="amber" value={courses.length} label="Assigned series" hint={`${lessons} lessons`} />
      </div>

      {/* Course progress + shortcuts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card padding="none" className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h3 className="font-display text-[15px] font-extrabold text-text">Series progress</h3>
            <Link href="/dashboard/hr/series" className="inline-flex items-center gap-1 text-[12px] font-extrabold text-cyan hover:underline">
              Schedule <ArrowRight size={11} />
            </Link>
          </div>
          {courses.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] font-semibold text-text2">No series assigned to your company yet.</p>
          ) : (
            <ul>
              {[...courses].sort((a, b) => a.phase - b.phase).map((course, i, arr) => {
                const stats = byCourse.find((c) => c.slug === course.slug);
                const overdueCount = overdue.find((o) => o.slug === course.slug)?.overdue ?? 0;
                const Icon = getCourseIcon(course.slug);
                return (
                  <li key={course.slug} className={i < arr.length - 1 ? 'border-b border-border' : ''}>
                    <Link
                      href={`/dashboard/hr/series/${course.slug}`}
                      className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-cyan-dimmer"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan">
                        <Icon size={17} strokeWidth={2.2} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-bold text-text">{course.title}</div>
                        <div className="truncate text-[11.5px] font-semibold text-text3">
                          Phase {course.phase}{overdueCount > 0 ? ` · ${plural(overdueCount, 'overdue lesson')}` : ''}
                        </div>
                      </div>
                      <div className="hidden w-36 sm:block">
                        <div className="mb-1 flex justify-between text-[11px] font-bold text-text3">
                          <span>Avg</span><span className="text-text2">{stats?.avg ?? 0}%</span>
                        </div>
                        <ProgressBar value={stats?.avg ?? 0} />
                      </div>
                      {overdueCount > 0 ? <Badge tone="rose">{overdueCount} overdue</Badge>
                        : !isSeriesOpen(stats) ? <Badge tone="neutral">Not open yet</Badge>
                        : <Badge tone="teal">On track</Badge>}
                      <ChevronRight size={15} className="hidden shrink-0 text-text3 sm:block" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <ShortcutsCard requests={requests} />
      </div>

      {/* At-risk employees + department breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card padding="none">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h3 className="font-display text-[15px] font-extrabold text-text">At-risk employees</h3>
            <Link href="/dashboard/hr/employees" className="inline-flex items-center gap-1 text-[12px] font-extrabold text-cyan hover:underline">
              View all <ArrowRight size={11} />
            </Link>
          </div>
          {atRisk.length === 0 ? (
            <p className="px-5 py-6 text-center text-[13px] font-semibold text-text2">Nobody is overdue right now. 🎉</p>
          ) : (
            <ul>
              {atRisk.slice(0, 6).map((r, i, arr) => (
                <li key={r.id} className={i < arr.length - 1 ? 'border-b border-border' : ''}>
                  <Link href={`/dashboard/hr/employees/${r.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-cyan-dimmer">
                    <Avatar name={r.name} size="sm" tone="amber" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-bold text-text">{r.name}</div>
                      <div className="text-[11.5px] font-semibold text-text3">{r.department} · {r.percent}% overall</div>
                    </div>
                    <span className="rounded-cin bg-rose/10 px-2 py-1 text-[10px] font-bold text-rose">{r.overdue} overdue</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding="none">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h3 className="font-display text-[15px] font-extrabold text-text">Department breakdown</h3>
          </div>
          {byDepartment.filter((d) => d.headcount > 0).length === 0 ? (
            <p className="px-5 py-6 text-center text-[13px] font-semibold text-text2">No departments with employees yet.</p>
          ) : (
            <ul>
              {[...byDepartment].filter((d) => d.headcount > 0).sort((a, b) => b.avg - a.avg).map((d, i, arr) => (
                <li key={d.department} className={cn('flex items-center gap-4 px-5 py-3', i < arr.length - 1 && 'border-b border-border')}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-bold text-text">{d.department}</div>
                    <div className="text-[11.5px] font-semibold text-text3">{plural(d.headcount, 'employee')}</div>
                  </div>
                  <div className="hidden w-28 sm:block">
                    <ProgressBar value={d.avg} />
                  </div>
                  <span className="w-9 text-right text-[12px] font-extrabold text-text2">{d.avg}%</span>
                  {d.atRisk > 0 && <Badge tone="rose">{d.atRisk}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function ShortcutsCard({ requests }: { requests: number }) {
  const items: { href: string; label: string; meta: string; icon: LucideIcon; tone: string }[] = [
    { href: '/dashboard/hr/analytics', label: 'Analytics', meta: '', icon: BarChart3, tone: 'text-cyan bg-cyan/10' },
    { href: '/dashboard/hr/employees', label: 'Employees', meta: '', icon: Users, tone: 'text-teal bg-teal/10' },
    { href: '/dashboard/hr/series', label: 'Series schedule', meta: '', icon: BookOpen, tone: 'text-violet bg-violet/10' },
    { href: '/dashboard/hr/employees?filter=requests', label: 'Access requests', meta: requests > 0 ? `${requests}` : '', icon: UserPlus, tone: 'text-amber bg-amber/10' },
    { href: '/dashboard/hr/quizzes', label: 'Quizzes', meta: '', icon: HelpCircle, tone: 'text-cyan bg-cyan/10' },
    { href: '/dashboard/hr/notifications', label: 'Notifications', meta: '', icon: Mail, tone: 'text-text2 bg-cyan/[0.06]' },
  ];
  return (
    <Card padding="lg">
      <h3 className="mb-4 font-display text-[15px] font-extrabold text-text">Shortcuts</h3>
      <div className="space-y-2.5">
        {items.map(({ href, label, meta, icon: Icon, tone }) => (
          <Link
            key={href}
            href={href}
            className="group flex items-center gap-3 rounded-cin border border-border px-3 py-2.5 transition-colors hover:bg-cyan-dimmer"
          >
            <span className={cn('flex h-9 w-9 items-center justify-center rounded-cin', tone)}><Icon size={16} /></span>
            <span className="flex-1 text-[13px] font-bold text-text">{label}</span>
            {meta && <Badge tone="amber">{meta}</Badge>}
            <ChevronRight size={15} className="text-text3 transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
    </Card>
  );
}
