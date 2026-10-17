'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LifeBuoy, LogOut, UserCircle2 } from 'lucide-react';
import { signOutUser } from '@/lib/beforeSignOut';

import { Avatar } from '@/components/ui';
import { openSupport } from '@/lib/services';
import { cn } from '@/lib/utils';
import type { UserRole } from '@/types';

const PROFILE_HREF: Record<UserRole, string> = {
  ADMIN: '/dashboard/admin/profile',
  HR: '/dashboard/hr/profile',
  EMPLOYEE: '/dashboard/employee/profile',
};

interface UserMenuProps {
  name: string;
  email?: string;
  image?: string | null;
  role: UserRole;
}

export function UserMenu({ name, email, image, role }: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Open user menu"
        className={cn(
          'flex rounded-cin transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/40',
          open && 'shadow-glow',
        )}
      >
        {/* 40px, matching the menu and notification buttons beside it in the top bar. */}
        <Avatar name={name} src={image} size="md" className="h-10 w-10" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-[260px] origin-top-right overflow-hidden rounded-cin-lg border border-border2 bg-[#0A1020] p-2 shadow-[0_16px_48px_rgba(0,0,0,0.6),0_0_0_1px_rgba(56,182,255,0.06)] animate-panel-in"
        >
          <div className="mb-1.5 flex items-center gap-3 rounded-cin border border-border bg-cyan-dimmer px-3 py-3">
            <Avatar name={name} src={image} size="md" />
            <div className="min-w-0">
              <div className="truncate text-[13px] font-extrabold text-text">{name}</div>
              {email && <div className="mt-0.5 truncate text-[11.5px] font-semibold text-text2">{email}</div>}
              <div className="mt-1 inline-block rounded-full bg-cyan-dim px-2 py-px text-[10px] font-extrabold uppercase tracking-wide text-cyan">
                {role}
              </div>
            </div>
          </div>

          <Link
            href={PROFILE_HREF[role]}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 rounded-cin px-3 py-2.5 text-[13px] font-bold text-text2 transition-colors hover:bg-cyan-dimmer hover:text-text"
          >
            <UserCircle2 size={16} className="text-cyan" />
            My Profile
          </Link>

          {role !== 'ADMIN' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); openSupport(); }}
              className="flex w-full items-center gap-3 rounded-cin px-3 py-2.5 text-[13px] font-bold text-text2 transition-colors hover:bg-cyan-dimmer hover:text-text"
            >
              <LifeBuoy size={16} className="text-teal" />
              Help &amp; support
            </button>
          )}

          <div className="my-1 h-px bg-border" />

          <button
            type="button"
            role="menuitem"
            onClick={() => signOutUser({ callbackUrl: '/auth/login' })}
            className="flex w-full items-center gap-3 rounded-cin px-3 py-2.5 text-[13px] font-bold text-rose/80 transition-colors hover:bg-rose/[0.06] hover:text-rose"
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}
