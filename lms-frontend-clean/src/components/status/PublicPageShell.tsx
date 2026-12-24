import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';

import logo from '@/assets/logo-badge.jpg';

/** Frame for the public pages anyone can open without signing in (status, SLA, privacy, terms). */
export function PublicPageShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="relative z-20 mx-auto min-h-screen w-full max-w-3xl px-4 py-8 sm:py-12">
      <header className="mb-8 flex flex-wrap items-center gap-4">
        <Link href="/auth/login" aria-label="Spaize Trans LMS sign in">
          <Image src={logo} alt="Spaize Trans" width={56} height={56} unoptimized
            className="rounded-full ring-1 ring-gold/40" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-text sm:text-3xl">{title}</h1>
          <p className="text-sm font-medium text-text2">{subtitle}</p>
        </div>
      </header>
      <div className="space-y-5">{children}</div>
      <footer className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-semibold text-text3">
        <Link href="/status" className="hover:text-text2">System status</Link>
        <Link href="/sla" className="hover:text-text2">Service levels</Link>
        <Link href="/privacy" className="hover:text-text2">Privacy</Link>
        <Link href="/terms" className="hover:text-text2">Terms</Link>
        <Link href="/auth/login" className="hover:text-text2">Sign in</Link>
        <span>Powered by <span className="font-extrabold text-text2">ViralgaraJ (Pvt) Ltd.</span></span>
      </footer>
    </main>
  );
}
