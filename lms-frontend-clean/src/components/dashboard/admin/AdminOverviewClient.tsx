'use client';

import Link from 'next/link';
import {
  AlertOctagon, ArrowRight, BarChart3, BookOpen, Building2, CheckCircle2, ChevronRight, HelpCircle, Mail, Mic2,
  Settings, UserCheck, UserPlus, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Avatar, Badge, Card, CompanyLogo, PageHeader, ProgressBar, StatCard, type BadgeTone } from '@/components/ui';
import type { OrgKpi } from '@/data/analytics';
import { cn } from '@/lib/utils';

export interface CompanyRow {
  id: string;
  name: string;
  logoUrl?: string | null;
  domain: string | null;
  active: boolean;
  createdAt: string;
  employees: number;
  avgProgress: number;
  atRisk: number;
  overdueSections: number;
  completedAll: number;
}

export interface UserRow {
  id: string;
  companyName?: string | null;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'HR' | 'EMPLOYEE';
  status: 'ACTIVE' | 'INACTIVE' | 'PENDING';
  awaitingApproval?: boolean;
  createdAt: string;
  lastLogin?: string | null;
}

export interface CourseRow {
  slug: string;
  title: string;
  sections?: unknown[];
}

interface Props {
  /** Platform-wide headline numbers (the charts live on the Analytics page). */
  org: OrgKpi;
  companies: CompanyRow[];
  users: UserRow[];
  courses: CourseRow[];
  presenterCount: number;
  quizCount: number;
}

const ROLE_TONE: Record<UserRow['role'], BadgeTone> = { ADMIN: 'violet', HR: 'cyan', EMPLOYEE: 'teal' };
const STATUS_TONE: Record<UserRow['status'], BadgeTone> = { ACTIVE: 'teal', PENDING: 'amber', INACTIVE: 'neutral' };

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function ago(iso?: string | null): string {
  if (!iso) return 'Never';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins || 1}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return days < 30 ? `${days}d ago` : new Date(iso).toLocaleDateString();
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

interface Attention {
  key: string;
  icon: LucideIcon;
  tone: 'amber' | 'rose' | 'cyan';
  title: string;
  detail: string;
  href: string;
  cta: string;
}

const ATTENTION_TONE: Record<Attention['tone'], string> = {
  amber: 'bg-amber/10 text-amber',
  rose: 'bg-rose/10 text-rose',
  cyan: 'bg-cyan/10 text-cyan',
};

function SectionHeader({ title, href, cta }: { title: string; href?: string; cta?: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border px-5 py-4">
      <h3 className="font-display text-[15px] font-extrabold text-text">{title}</h3>
      {href && (
        <Link href={href} className="inline-flex items-center gap-1 text-[12px] font-extrabold text-cyan hover:underline">
          {cta ?? 'View all'} <ArrowRight size={12} />
        </Link>
      )}
    </div>
  );
}

export function AdminOverviewClient({ org, companies, users, courses, presenterCount, quizCount }: Props) {

  const activeCompanies = companies.filter((c) => c.active).length;
  const inactiveCompanies = companies.length - activeCompanies;
  const hrCount = users.filter((u) => u.role === 'HR').length;
  const employeeCount = users.filter((u) => u.role === 'EMPLOYEE').length;
  const requests = users.filter((u) => u.awaitingApproval).length;
  const invited = users.filter((u) => u.status === 'PENDING' && !u.awaitingApproval).length;
  const lessons = courses.reduce((n, c) => n + (c.sections?.length ?? 0), 0);
  const activeUsers = users.filter((u) => u.status === 'ACTIVE').length;

  const recentUsers = [...users]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 6);

  const recentSignIns = users
    .filter((u) => u.lastLogin)
    .sort((a, b) => new Date(b.lastLogin!).getTime() - new Date(a.lastLogin!).getTime())
    .slice(0, 6);

  // What needs a human decision today, computed from live data.
  const attention: Attention[] = [];
  if (requests > 0) attention.push({
    key: 'requests', icon: UserPlus, tone: 'amber',
    title: `${plural(requests, 'access request')} waiting`,
    detail: 'People asked to join and are waiting for approval.',
    href: '/dashboard/admin/users?filter=requests', cta: 'Review',
  });
  if (org.atRisk > 0) attention.push({
    key: 'risk', icon: AlertOctagon, tone: 'rose',
    title: `${plural(org.atRisk, 'employee')} at risk`,
    detail: `${plural(org.overdueSections, 'overdue lesson')} across all companies.`,
    href: '/dashboard/admin/analytics?focus=at-risk', cta: 'Investigate',
  });
  if (invited > 0) attention.push({
    key: 'invited', icon: Mail, tone: 'cyan',
    title: `${plural(invited, 'invitation')} not accepted`,
    detail: 'These accounts have not set a password yet.',
    href: '/dashboard/admin/users?filter=invited', cta: 'View invitations',
  });
  if (inactiveCompanies > 0) attention.push({
    key: 'inactive', icon: Building2, tone: 'cyan',
    title: inactiveCompanies === 1 ? '1 inactive company' : `${inactiveCompanies} inactive companies`,
    detail: 'Their users can not sign in.',
    href: '/dashboard/admin/companies?filter=inactive', cta: 'Manage',
  });

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title={`${greeting()}, Admin`}
        subtitle={`${today} · ${plural(companies.length, 'company').replace('companys', 'companies')} · ${plural(users.length, 'user')}`}
        actions={
          <div className="flex gap-2">
            <Link
              href="/dashboard/admin/users"
              className="inline-flex items-center gap-2 rounded-cin border border-border px-3.5 py-2 text-[13px] font-bold text-text2 transition-colors hover:bg-cyan-dimmer hover:text-text"
            >
              <UserPlus size={15} /> Manage users
            </Link>
            <Link
              href="/dashboard/admin/analytics"
              className="inline-flex items-center gap-2 rounded-cin border border-cyan/30 bg-cyan/10 px-3.5 py-2 text-[13px] font-bold text-cyan transition-colors hover:bg-cyan/15"
            >
              <BarChart3 size={15} /> Full analytics
            </Link>
          </div>
        }
      />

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
          // flex + flex-1 (not a fixed grid-cols-N) so 1-3 cards always fill the
          // full row width evenly — a fixed 4-column grid left a blank gap on the
          // right whenever there were fewer than 4 open items (the common case).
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

      {/* Platform KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Building2} tone="cyan" value={companies.length} label="Companies"
          hint={`${activeCompanies} active`} />
        <StatCard icon={Users} tone="violet" value={users.length} label="Total users"
          hint={`${hrCount} HR · ${employeeCount} employees`} />
        <StatCard icon={BookOpen} tone="teal" value={courses.length} label="Series"
          hint={`${lessons} lessons · ${quizCount} quizzes`} />
        <StatCard icon={UserCheck} tone="amber" value={activeUsers} label="Active users"
          hint={requests > 0 ? `${requests} awaiting approval` : invited > 0 ? `${invited} invited` : 'All accounts active'} />
      </div>

      {/* Companies + shortcuts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card padding="none" className="lg:col-span-2">
          <SectionHeader title="Companies" href="/dashboard/admin/companies" cta="Manage" />
          {companies.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] font-semibold text-text2">No companies yet.</p>
          ) : (
            <>
              {/* Column labels once, so every row lines up under them. */}
              <div className="flex items-center gap-4 border-b border-border px-5 py-2 text-[10.5px] font-extrabold uppercase tracking-wider text-text3">
                <span className="flex-1">Company</span>
                <span className="hidden w-48 sm:block">Avg. progress</span>
                <span className="w-24 text-right">Status</span>
              </div>
              <ul>
                {[...companies].sort((a, b) => b.employees - a.employees).map((c, i, arr) => (
                  <li key={c.id} className={cn('flex items-center gap-4 px-5 py-3.5', i < arr.length - 1 && 'border-b border-border')}>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <CompanyLogo name={c.name} url={c.logoUrl} size={32} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13.5px] font-bold text-text">{c.name}</span>
                          {!c.active && <Badge tone="neutral">Inactive</Badge>}
                        </div>
                        <div className="truncate text-[11.5px] font-semibold text-text3">
                          {plural(c.employees, 'employee')}{c.domain ? ` · ${c.domain}` : ''}
                          {c.overdueSections > 0 ? ` · ${plural(c.overdueSections, 'overdue lesson')}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="hidden w-48 items-center gap-3 sm:flex">
                      {c.employees === 0 ? (
                        <span className="text-[12px] font-semibold text-text3">No learners yet</span>
                      ) : (
                        <>
                          {/* A tiny non-zero value still shows as a visible dot, not a sliver. */}
                          <ProgressBar value={c.avgProgress > 0 ? Math.max(c.avgProgress, 4) : 0} className="flex-1" />
                          <span className="w-9 text-right text-[12px] font-extrabold tabular-nums text-text2">{c.avgProgress}%</span>
                        </>
                      )}
                    </div>
                    <div className="flex w-24 justify-end">
                      {c.employees === 0 ? <Badge tone="neutral">Empty</Badge>
                        : c.atRisk > 0 ? <Badge tone="rose">{c.atRisk} at risk</Badge>
                          : <Badge tone="teal">On track</Badge>}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <ShortcutsCard courses={courses.length} quizCount={quizCount} presenterCount={presenterCount} />
      </div>

      {/* People + content */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card padding="none" className="lg:col-span-2">
          <SectionHeader title="Recently added users" href="/dashboard/admin/users" cta="Manage users" />
          {recentUsers.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] font-semibold text-text2">No users yet.</p>
          ) : (
            <ul>
              {recentUsers.map((u, i) => (
                <li key={u.id} className={cn('flex items-center gap-3 px-5 py-3', i < recentUsers.length - 1 && 'border-b border-border')}>
                  <Avatar name={u.fullName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-bold text-text">{u.fullName}</div>
                    <div className="truncate text-[11.5px] font-semibold text-text3">
                      {u.email}{u.companyName ? ` · ${u.companyName}` : ''}
                    </div>
                  </div>
                  <span className="hidden text-[11.5px] font-semibold text-text3 sm:block">{ago(u.createdAt)}</span>
                  <Badge tone={ROLE_TONE[u.role]}>{u.role}</Badge>
                  {u.awaitingApproval
                    ? <Badge tone="amber">requested</Badge>
                    : <Badge tone={STATUS_TONE[u.status]}>{u.status.toLowerCase()}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding="none">
          <SectionHeader title="Recent sign-ins" />
          {recentSignIns.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] font-semibold text-text2">No sign-ins yet.</p>
          ) : (
            <ul>
              {recentSignIns.map((u, i) => (
                <li key={u.id} className={cn('flex items-center gap-3 px-5 py-3', i < recentSignIns.length - 1 && 'border-b border-border')}>
                  <Avatar name={u.fullName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-bold text-text">{u.fullName}</div>
                    <div className="truncate text-[11.5px] font-semibold text-text3">{u.companyName ?? u.email}</div>
                  </div>
                  <span className="text-[11.5px] font-semibold text-text3">{ago(u.lastLogin)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function ShortcutsCard({ courses, quizCount, presenterCount }: { courses: number; quizCount: number; presenterCount: number }) {
  const items: { href: string; label: string; meta: string; icon: LucideIcon; tone: string }[] = [
    { href: '/dashboard/admin/analytics', label: 'Analytics', meta: '', icon: BarChart3, tone: 'text-cyan bg-cyan/10' },
    { href: '/dashboard/admin/series', label: 'Series', meta: `${courses}`, icon: BookOpen, tone: 'text-teal bg-teal/10' },
    { href: '/dashboard/admin/quizzes', label: 'Quizzes', meta: `${quizCount}`, icon: HelpCircle, tone: 'text-amber bg-amber/10' },
    { href: '/dashboard/admin/presenters', label: 'Presenters', meta: `${presenterCount}`, icon: Mic2, tone: 'text-violet bg-violet/10' },
    { href: '/dashboard/admin/email-settings', label: 'Email alerts', meta: '', icon: Mail, tone: 'text-cyan bg-cyan/10' },
    { href: '/dashboard/admin/settings', label: 'Settings', meta: '', icon: Settings, tone: 'text-text2 bg-cyan/[0.06]' },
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
            {meta && <span className="text-[12px] font-bold text-text3">{meta}</span>}
            <ChevronRight size={15} className="text-text3 transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
    </Card>
  );
}
