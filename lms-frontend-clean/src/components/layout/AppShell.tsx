'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import { SessionGuard } from './SessionGuard';
import { StatusBanner } from '@/components/status/StatusBanner';
import { SupportDialogHost } from '@/components/dashboard/shared/SupportContact';
import { Sidebar, useSidebarData } from './Sidebar';
import { TopBar } from './TopBar';
import { cn } from '@/lib/utils';
import type { UserRole } from '@/types';

export interface AppShellProps {
  role: UserRole;
  user: { name?: string | null; email?: string | null; image?: string | null };
  children: React.ReactNode;
}

/**
 * Responsive dashboard shell: fixed sidebar rail on desktop, off-canvas drawer
 * on small screens. The fixed aurora background lives in the root layout; this
 * shell sits in the z-10 content layer above it.
 *
 * Sized to the dynamic viewport (100dvh), not 100vh: on phones 100vh is the height with
 * the browser toolbar hidden, so a 100vh shell runs under the toolbar and the end of every
 * page can't be scrolled into view (and iOS scrolls the top bar away to make up the gap).
 */
export function AppShell({ role, user, children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  // Loaded once for both sidebars (desktop rail + mobile drawer).
  const sidebarData = useSidebarData(role);

  // Close the drawer whenever the route changes.
  useEffect(() => setDrawerOpen(false), [pathname]);

  // Lock body scroll while the drawer is open.
  useEffect(() => {
    if (drawerOpen) {
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = ''; };
    }
  }, [drawerOpen]);

  return (
    <div className="flex h-screen overflow-hidden text-text supports-[height:100dvh]:h-dvh">
      <SessionGuard />
      <SupportDialogHost role={role} user={user} />
      {/* Desktop rail */}
      <div className="hidden lg:flex">
        <Sidebar role={role} user={user} data={sidebarData} />
      </div>

      {/* Mobile drawer + backdrop */}
      <div
        className={cn(
          'fixed inset-0 z-50 lg:hidden transition-opacity duration-300',
          drawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <div className="absolute inset-0 bg-void/70 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
        <div
          className={cn(
            'absolute inset-y-0 left-0 transition-transform duration-300 ease-out',
            drawerOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <Sidebar role={role} user={user} data={sidebarData} onNavigate={() => setDrawerOpen(false)} />
        </div>
      </div>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar role={role} user={user} onMenuClick={() => setDrawerOpen(true)} />
        {/* Bottom padding clears the iPhone home indicator. */}
        <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6">
          <div className="mx-auto max-w-7xl"><StatusBanner />{children}</div>
        </main>
      </div>
    </div>
  );
}
