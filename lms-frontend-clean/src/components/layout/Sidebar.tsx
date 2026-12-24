'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOutUser } from '@/lib/beforeSignOut';
import {
  Activity, BarChart3, Bell, BookOpen, Building, Building2, ClipboardCheck, History, LayoutDashboard, LifeBuoy, LogOut,
  Mail, MessageSquareText, Package, Settings, ShieldCheck, TrendingUp, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { Course } from '@/data/courses';
import { getCourseIcon } from '@/data/courseIcons';
import { Avatar } from '@/components/ui';
import { LMSLogo } from '@/components/ui/LMSLogo';
import {
  AUDIT_BADGE_EVENT, FEEDBACK_BADGE_EVENT, SEATS_EVENT, accessRequestApi, auditApi, auditLastSeen, courseApi, feedbackApi,
  openSupport, seatApi,
} from '@/lib/services';
import { cn } from '@/lib/utils';
import type { UserRole } from '@/types';

interface NavItem {
  href: string;
  icon: LucideIcon;
  label: string;
  /** Small count bubble (e.g. pending access requests). */
  badge?: number;
}

interface NavGroup {
  section: string;
  items: NavItem[];
}

function buildEmployeeNav(courses: Course[]): NavGroup[] {
  return [
    { section: 'Learning', items: [
      { href: '/dashboard/employee/series', icon: BookOpen, label: 'My Series' },
      { href: '/dashboard/employee/progress', icon: TrendingUp, label: 'My Progress' },
      { href: '/dashboard/employee/feedback', icon: MessageSquareText, label: 'My Feedback' },
      { href: '/dashboard/employee/notifications', icon: Bell, label: 'Notifications' },
    ] },
    { section: 'Series', items: courses.map<NavItem>((course) => ({
      href: `/dashboard/employee/series/${course.slug}`,
      icon: getCourseIcon(course.slug),
      label: course.title,
    })) },
  ];
}

const ADMIN_NAV: NavGroup[] = [
  { section: 'Overview', items: [{ href: '/dashboard/admin', icon: LayoutDashboard, label: 'Dashboard' }] },
  { section: 'Management', items: [
    { href: '/dashboard/admin/companies', icon: Building, label: 'Companies' },
    { href: '/dashboard/admin/users', icon: Users, label: 'User Management' },
    { href: '/dashboard/admin/departments', icon: Building2, label: 'Departments' },
    { href: '/dashboard/admin/series', icon: BookOpen, label: 'Series' },
    { href: '/dashboard/admin/quizzes', icon: ClipboardCheck, label: 'Quizzes' },
    { href: '/dashboard/admin/presenters', icon: ShieldCheck, label: 'Presenters' },
    { href: '/dashboard/admin/feedback', icon: MessageSquareText, label: 'Feedback' },
    { href: '/dashboard/admin/seats', icon: Package, label: 'Employee Seats' },
  ] },
  { section: 'System', items: [
    { href: '/dashboard/admin/analytics', icon: BarChart3, label: 'Analytics' },
    { href: '/dashboard/admin/hr-activity', icon: History, label: 'HR Activity' },
    { href: '/dashboard/admin/notifications', icon: Bell, label: 'Notifications' },
    { href: '/dashboard/admin/email-settings', icon: Mail, label: 'Email Alerts' },
    { href: '/dashboard/admin/status', icon: Activity, label: 'Status Page' },
    { href: '/dashboard/admin/settings', icon: Settings, label: 'Settings' },
  ] },
];

const HR_NAV: NavGroup[] = [
  { section: 'Overview', items: [{ href: '/dashboard/hr', icon: LayoutDashboard, label: 'Dashboard' }] },
  { section: 'Team', items: [
    { href: '/dashboard/hr/employees', icon: Users, label: 'Employees' },
    { href: '/dashboard/hr/series', icon: BookOpen, label: 'Series' },
    { href: '/dashboard/hr/quizzes', icon: ClipboardCheck, label: 'Quizzes' },
    { href: '/dashboard/hr/feedback', icon: MessageSquareText, label: 'Feedback' },
  ] },
  { section: 'Insights', items: [
    { href: '/dashboard/hr/analytics', icon: BarChart3, label: 'Analytics' },
    { href: '/dashboard/hr/notifications', icon: Bell, label: 'Notifications' },
  ] },
];

function navForRole(role: UserRole, courses: Course[]): NavGroup[] {
  switch (role) {
    case 'ADMIN': return ADMIN_NAV;
    case 'HR': return HR_NAV;
    case 'EMPLOYEE': return buildEmployeeNav(courses);
  }
}

const ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: 'Administrator Access',
  HR: 'HR Personnel',
  EMPLOYEE: 'Employee Access',
};

const DASHBOARD_HREF: Record<UserRole, string> = {
  ADMIN: '/dashboard/admin',
  HR: '/dashboard/hr',
  EMPLOYEE: '/dashboard/employee',
};

const PROFILE_HREF: Record<UserRole, string> = {
  ADMIN: '/dashboard/admin/profile',
  HR: '/dashboard/hr/profile',
  EMPLOYEE: '/dashboard/employee/profile',
};

const ROOT_HREFS = ['/dashboard/admin', '/dashboard/hr', '/dashboard/employee', '/dashboard/employee/series'];

export interface SidebarProps {
  role: UserRole;
  user: { name?: string | null; email?: string | null; image?: string | null };
  /** Course list and badge counts, loaded once by the shell (see useSidebarData). */
  data: SidebarData;
  /** Called when a nav link is clicked (used to close the mobile drawer). */
  onNavigate?: () => void;
}

export interface SidebarData {
  courses: Course[];
  pending: number;
  feedbackBadge: number;
  activityBadge: number;
  seatBadge: number;
}

/**
 * The sidebar's course list and badge counts. The shell renders two sidebars (the desktop
 * rail and the mobile drawer); loading these once here and passing them to both stops every
 * count request going out twice on each page (A15).
 */
export function useSidebarData(role: UserRole): SidebarData {
  const pathname = usePathname();
  const [courses, setCourses] = useState<Course[]>([]);

  // Employees get a per-course nav section, sourced from the backend catalog.
  useEffect(() => {
    if (role !== 'EMPLOYEE') return;
    let active = true;
    courseApi.list().then((cs) => { if (active) setCourses(cs); }).catch(() => {});
    return () => { active = false; };
  }, [role]);

  // Pending "Request Access" count for the badge (admin + HR); refreshed on navigation.
  const [pending, setPending] = useState(0);
  useEffect(() => {
    if (role !== 'ADMIN' && role !== 'HR') return;
    let active = true;
    accessRequestApi.count().then((n) => { if (active) setPending(n); }).catch(() => {});
    return () => { active = false; };
  }, [role, pathname]);

  // Feedback badge: new feedback for admins, unread replies for employees.
  const [feedbackBadge, setFeedbackBadge] = useState(0);
  useEffect(() => {
    if (role !== 'ADMIN' && role !== 'EMPLOYEE') return;
    let active = true;
    const load = () => (role === 'ADMIN' ? feedbackApi.newCount() : feedbackApi.unreadCount())
      .then((n) => { if (active) setFeedbackBadge(n); }).catch(() => {});
    load();
    window.addEventListener(FEEDBACK_BADGE_EVENT, load);
    return () => { active = false; window.removeEventListener(FEEDBACK_BADGE_EVENT, load); };
  }, [role, pathname]);

  // HR activity since this admin last opened the log (first time: the last 7 days).
  const [activityBadge, setActivityBadge] = useState(0);
  useEffect(() => {
    if (role !== 'ADMIN') return;
    let active = true;
    const load = () => {
      const since = auditLastSeen() ?? new Date(Date.now() - 7 * 86_400_000).toISOString();
      auditApi.countSince(since).then((n) => { if (active) setActivityBadge(n); }).catch(() => {});
    };
    load();
    window.addEventListener(AUDIT_BADGE_EVENT, load);
    return () => { active = false; window.removeEventListener(AUDIT_BADGE_EVENT, load); };
  }, [role, pathname]);

  // Seat-package requests waiting for an admin.
  const [seatBadge, setSeatBadge] = useState(0);
  useEffect(() => {
    if (role !== 'ADMIN') return;
    let active = true;
    const load = () => seatApi.pendingCount().then((n) => { if (active) setSeatBadge(n); }).catch(() => {});
    load();
    window.addEventListener(SEATS_EVENT, load);
    return () => { active = false; window.removeEventListener(SEATS_EVENT, load); };
  }, [role, pathname]);

  return { courses, pending, feedbackBadge, activityBadge, seatBadge };
}

export function Sidebar({ role, user, data, onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  // Next's router cache can serve a stale RSC payload for a route visited
  // recently — including re-clicking the page you're already on, where <Link>
  // alone does nothing. `<Link>`'s onClick still fires in that case, so calling
  // refresh() here forces a real server refetch every time, on top of Link's
  // own navigation (ctrl/cmd/middle-click "open in new tab" still works normally).
  const refreshOnClick = () => {
    onNavigate?.();
    router.refresh();
  };

  const { courses, pending, feedbackBadge, activityBadge, seatBadge } = data;

  const groups = navForRole(role, courses).map((g) => ({
    ...g,
    items: g.items.map((i) => (
      i.href === '/dashboard/admin/feedback' || i.href === '/dashboard/employee/feedback' ? { ...i, badge: feedbackBadge }
      : i.href === '/dashboard/admin/hr-activity' ? { ...i, badge: activityBadge }
      : i.href === '/dashboard/admin/seats' ? { ...i, badge: seatBadge }
      : i.href === '/dashboard/admin/users' || i.href === '/dashboard/hr/employees' ? { ...i, badge: pending } : i
    )),
  }));

  return (
    <aside className="relative flex h-full w-[252px] min-w-[252px] flex-col overflow-hidden bg-panel2 backdrop-blur-xl border-r border-border">
      {/* top radial glow + gradient left edge */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-[radial-gradient(ellipse_at_50%_-20%,rgba(56,182,255,0.14),transparent_65%)]" />
      <div
        className="pointer-events-none absolute left-0 top-0 h-full w-[2px]"
        style={{
          background: 'linear-gradient(180deg,transparent,#38B6FF 30%,#9B6CFF 60%,#00DCA0 85%,transparent)',
          boxShadow: '0 0 14px rgba(56,182,255,0.45)',
        }}
      />

      {/* Logo */}
      <div className="relative z-10 border-b border-border px-5 pt-5 pb-4">
        <Link
          href={DASHBOARD_HREF[role]}
          onClick={refreshOnClick}
          className="flex items-center gap-3 rounded-cin outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-cyan/40"
        >
          <LMSLogo showTagline />
        </Link>
      </div>

      {/* Status badge */}
      <div className="relative z-10 mx-4 mt-3 mb-2 inline-flex w-fit items-center gap-2 rounded-cin border border-teal/30 bg-ok-dim px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-teal shadow-[0_0_10px_rgba(0,220,160,0.1)]">
        <span className="h-1.5 w-1.5 rounded-full bg-teal shadow-[0_0_6px_var(--teal)] animate-blink" />
        {ROLE_LABEL[role]}
      </div>

      {/* Nav */}
      <nav className="relative z-10 flex-1 overflow-y-auto px-2.5 pb-3">
        {groups.map((group) => (
          <div key={group.section} className="mt-1.5">
            <p className="px-3 pt-2.5 pb-1.5 text-[9px] font-bold uppercase tracking-[0.2em] text-text3">
              {group.section}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = ROOT_HREFS.includes(item.href)
                  ? pathname === item.href
                  : pathname.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <NavLink item={item} isActive={isActive} onNavigate={refreshOnClick} />
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* User footer */}
      <Link
        href={PROFILE_HREF[role]}
        onClick={refreshOnClick}
        title="View profile"
        className="relative z-10 flex items-center gap-2.5 border-t border-border bg-cyan/[0.03] px-4 py-3 outline-none transition-colors hover:bg-cyan/[0.06] focus-visible:bg-cyan/[0.06]"
      >
        <Avatar name={user.name ?? undefined} src={user.image} size="sm"
          className="text-[11px] from-cyan/45 to-violet/35" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold text-text2">{user.name ?? 'User'}</div>
          {user.email && <div className="truncate text-[10.5px] text-text3">{user.email}</div>}
        </div>
      </Link>

      {/* Help & support: a footer row between the profile and Sign Out, for employees and HR (admins set the details). */}
      {role !== 'ADMIN' && (
        <button
          type="button"
          onClick={() => { onNavigate?.(); openSupport(); }}
          className="relative z-10 flex items-center gap-2 border-t border-border px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-teal/70 transition-colors hover:bg-teal/[0.06] hover:text-teal"
        >
          <LifeBuoy size={15} />
          Help &amp; Support
        </button>
      )}

      {/* Sign out */}
      <button
        onClick={() => signOutUser({ callbackUrl: '/auth/login' })}
        className="relative z-10 flex items-center gap-2 border-t border-border px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-rose/60 transition-colors hover:bg-rose/[0.06] hover:text-rose"
      >
        <LogOut size={15} />
        Sign Out
      </button>
    </aside>
  );
}

function NavLink({ item, isActive, onNavigate }: { item: NavItem; isActive: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      title={item.label}
      onClick={onNavigate}
      className={cn(
        'group flex items-center gap-3 rounded-cin border px-3 py-2 text-[13.5px] font-medium transition-all duration-200',
        isActive
          ? 'border-border2 bg-cyan-dim font-bold text-cyan shadow-glow'
          : 'border-transparent text-text3 hover:border-border hover:bg-cyan-dimmer hover:text-text',
      )}
    >
      <span
        className={cn(
          'flex h-[30px] w-[30px] flex-shrink-0 items-center justify-center rounded-[9px] border transition-all',
          isActive ? 'border-border2 bg-cyan/[0.16]' : 'border-border bg-cyan/[0.07] group-hover:border-border2',
        )}
      >
        <Icon size={14} strokeWidth={2.2} />
      </span>
      <span className="truncate">{item.label}</span>
      {!!item.badge && (
        <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1.5 text-[10.5px] font-extrabold text-black">
          {item.badge > 99 ? '99+' : item.badge}
        </span>
      )}
    </Link>
  );
}
