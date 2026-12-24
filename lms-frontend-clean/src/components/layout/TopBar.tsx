'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';

import { IconButton } from '@/components/ui';
import { LMSLogo } from '@/components/ui/LMSLogo';
import { useBreadcrumbLabel } from './BreadcrumbLabel';
import { NotificationBell } from './NotificationBell';
import { UserMenu } from './UserMenu';
import type { UserRole } from '@/types';

const HOME_HREF: Record<UserRole, string> = {
  ADMIN: '/dashboard/admin',
  HR: '/dashboard/hr',
  EMPLOYEE: '/dashboard/employee',
};

const SEGMENT_LABELS: Record<string, string> = {
  admin: 'Admin', hr: 'HR', employee: 'Home',
  courses: 'Series', presenters: 'Presenters', settings: 'Settings', feedback: 'Feedback', 'hr-activity': 'HR Activity', seats: 'Employee Seats',
  users: 'User Management', employees: 'Employees', analytics: 'Analytics', 'email-settings': 'Email Alerts',
  progress: 'My Progress', notifications: 'Notifications',
  profile: 'Profile', new: 'New', dashboard: 'Dashboard',
};

function labelFor(segment: string): string {
  return SEGMENT_LABELS[segment] ?? segment.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface TopBarProps {
  user: { name?: string | null; email?: string | null; image?: string | null };
  role: UserRole;
  onMenuClick: () => void;
}

/**
 * Breadcrumb paths that are only folders, with no page of their own: shown as plain text, not a
 * link to a 404 (E3). breadcrumbs.test.ts checks this against src/app.
 */
export const PATHS_WITHOUT_PAGE: ReadonlySet<string> = new Set(['/dashboard/employee/presenters']);

export function TopBar({ user, role, onMenuClick }: TopBarProps) {
  const pathname = usePathname();
  const pageLabel = useBreadcrumbLabel(pathname);
  // Breadcrumb from the path segments after /dashboard. Each links to its page; the last
  // is the current page, named by the page itself when it's a record (an employee, a course).
  const segments = pathname.split('/').filter(Boolean).slice(1);
  const isId = (seg: string) => seg.length >= 24 || /^c[a-z0-9]{20,}$/i.test(seg);
  const crumbs = segments
    .map((seg, i) => ({
      href: `/dashboard/${segments.slice(0, i + 1).join('/')}`,
      label: i === segments.length - 1 && pageLabel ? pageLabel : isId(seg) ? 'Details' : labelFor(seg),
    }))
    .filter((c, i) => i === segments.length - 1 || !isId(segments[i]));

  return (
    <header className="relative z-40 flex h-[62px] flex-shrink-0 items-center gap-2.5 border-b border-border bg-void/75 px-4 backdrop-blur-lg sm:px-5">
      {/* Mobile menu */}
      <IconButton aria-label="Open navigation" onClick={onMenuClick} className="lg:hidden">
        <Menu size={18} />
      </IconButton>

      {/* Phones: the logo instead of the breadcrumb (no room for a readable path). */}
      <Link href={HOME_HREF[role]} aria-label="Spaize Trans home" className="min-w-0 rounded-cin md:hidden">
        <LMSLogo size="sm" />
      </Link>

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center md:flex gap-1.5 text-[12.5px] font-semibold text-text3">
        {crumbs.map((c, i) => (
          <span key={c.href} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <span className="text-text3" aria-hidden>›</span>}
            {i === crumbs.length - 1 ? (
              <span className="truncate text-text" aria-current="page">{c.label}</span>
            ) : PATHS_WITHOUT_PAGE.has(c.href) ? (
              <span className="truncate text-text2">{c.label}</span>
            ) : (
              <Link href={c.href} className="truncate text-cyan glow-text-cyan hover:underline">{c.label}</Link>
            )}
          </span>
        ))}
      </nav>

      <div className="flex-1" />

      {/* Notifications */}
      <NotificationBell role={role} email={user.email} />

      {/* User */}
      <UserMenu name={user.name ?? 'User'} email={user.email ?? undefined} image={user.image} role={role} />
    </header>
  );
}
