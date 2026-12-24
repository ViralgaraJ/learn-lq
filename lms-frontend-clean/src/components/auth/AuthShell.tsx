import { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';

import logo from '@/assets/logo-badge.jpg';

/**
 * Shared auth-screen panel (logo + heading + footer). Every auth page — sign in,
 * register, password reset, invites — renders through this so they stay identical.
 */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <main className="relative z-20 flex min-h-screen items-center justify-center px-4 py-6">
      <div className="w-full max-w-[440px] space-y-6 rounded-cin-xl bg-panel p-8 shadow-glow panel-glass animate-panel-in">
        <div className="flex justify-center">
          <Image
            src={logo}
            alt="Spaize Trans — Learn, Grow, Lead. LMS for Executive Excellence"
            width={132}
            height={132}
            priority
            unoptimized
            className="rounded-full shadow-[0_0_32px_rgba(224,165,59,0.22)] ring-1 ring-gold/40"
          />
        </div>
        <div>
          <h1 className="mb-1.5 font-display text-3xl font-extrabold tracking-tight text-text">{title}</h1>
          <p className="text-sm font-medium text-text2">{subtitle}</p>
        </div>
        {children}
        <p className="text-center text-xs font-semibold text-text3">
          Powered by <span className="font-extrabold text-text2">ViralgaraJ (Pvt) Ltd.</span>
        </p>
        <p className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-center text-xs font-semibold text-text3">
          <Link href="/status" className="hover:text-text2">System status</Link>
          <Link href="/sla" className="hover:text-text2">Service levels</Link>
          <Link href="/privacy" className="hover:text-text2">Privacy</Link>
          <Link href="/terms" className="hover:text-text2">Terms</Link>
        </p>
      </div>
    </main>
  );
}
