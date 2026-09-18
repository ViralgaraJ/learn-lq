import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';

import { LMSLogo } from '@/components/ui/LMSLogo';
import { Button, Card } from '@/components/ui';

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
              We couldn&apos;t find what you were looking for. The link may have moved, or the
              course you opened no longer exists.
            </p>
          </div>

          <Link href="/dashboard/employee" className="block">
            <Button className="w-full">
              <ArrowLeft size={14} />
              Back to my courses
            </Button>
          </Link>
        </Card>
      </div>
    </main>
  );
}
