'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LogOut, UserCircle2 } from 'lucide-react';
import { signOut } from 'next-auth/react';

import { Avatar } from '@/components/ui';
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
  role: UserRole;
}

export function UserMenu({ name, email, role }: UserMenuProps) {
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
          'rounded-cin transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/40',
          open && 'shadow-glow',
        )}
      >
        <Avatar name={name} size="md" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-[244px] rounded-cin-lg border border-border bg-panel2 p-2 shadow-glow-vc backdrop-blur-xl animate-panel-in"
        >
          <div className="mb-1 rounded-cin border border-border bg-cyan-dimmer px-3 py-2.5">
            <div className="truncate text-[13px] font-extrabold text-text">{name}</div>
            {email && <div className="mt-0.5 truncate text-[11.5px] font-semibold text-text3">{email}</div>}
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

          <button
            type="button"
            role="menuitem"
            onClick={() => signOut({ callbackUrl: '/auth/login' })}
            className="mt-0.5 flex w-full items-center gap-3 rounded-cin px-3 py-2.5 text-[13px] font-bold text-rose/70 transition-colors hover:bg-rose/[0.06] hover:text-rose"
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}
