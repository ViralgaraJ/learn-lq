import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';

import { LMSLogo } from '@/components/ui/LMSLogo';
import { Card } from '@/components/ui';

export default function NotFound() {
  return (
    <main className="relative z-10 flex min-h-screen items-center justify-center p-6 text-text">
      <div className="w-full max-w-md space-y-8 text-center animate-panel-in">
        <div className="flex justify-center">
          <LMSLogo size="lg" showTagline />
        </div>

        <Card glow padding="lg" className="space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan shadow-glow">
            <Compass size={28} />
          </div>

          <div className="space-y-2">
            <p className="font-display text-[44px] font-extrabold leading-none tracking-tight text-text glow-text-cyan">
              404
            </p>
            <h1 className="font-display text-xl font-extrabold text-text">Page not found</h1>
            <p className="text-sm font-medium leading-relaxed text-text2">
              We couldn&apos;t find what you were looking for. The link may have moved, or what
              you opened no longer exists.
            </p>
          </div>

          {/* /dashboard sends each role to its own home (see middleware). */}
          <Link
            href="/dashboard"
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-cin bg-gradient-to-r from-cyan to-violet px-4 font-display text-sm font-bold text-white shadow-glow transition-all hover:from-cyan/90 hover:to-violet/90 hover:shadow-glow-lg"
          >
            <ArrowLeft size={14} />
            Back to dashboard
          </Link>
        </Card>
      </div>
    </main>
  );
}
