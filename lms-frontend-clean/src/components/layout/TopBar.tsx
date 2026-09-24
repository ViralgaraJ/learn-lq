'use client';

import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';

import { IconButton } from '@/components/ui';
import { NotificationBell } from './NotificationBell';
import { UserMenu } from './UserMenu';
import type { UserRole } from '@/types';

const SEGMENT_LABELS: Record<string, string> = {
  admin: 'Admin', hr: 'HR', employee: 'Home',
  courses: 'Courses', presenters: 'Presenters', settings: 'Settings',
  users: 'User Management', employees: 'Employees', analytics: 'Analytics',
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

export function TopBar({ user, role, onMenuClick }: TopBarProps) {
  const pathname = usePathname();
  // Breadcrumb from path segments after /dashboard (skip dynamic-id-looking segments)
  const segments = pathname.split('/').filter(Boolean).slice(1);
  const crumbs = segments
    .filter((s) => s.length < 24 && !/^c[a-z0-9]{20,}$/i.test(s))
    .map(labelFor);

  return (
    <header className="relative z-40 flex h-[62px] flex-shrink-0 items-center gap-2.5 border-b border-border bg-void/75 px-4 backdrop-blur-lg sm:px-5">
      {/* Mobile menu */}
      <IconButton aria-label="Open navigation" onClick={onMenuClick} className="lg:hidden">
        <Menu size={18} />
      </IconButton>

      {/* Breadcrumb */}
      <nav className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-semibold text-text3">
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1.5">
            {i > 0 && <span className="text-text3">›</span>}
            <span className={i === crumbs.length - 1 ? 'truncate text-text' : 'truncate text-cyan glow-text-cyan'}>
              {c}
            </span>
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
