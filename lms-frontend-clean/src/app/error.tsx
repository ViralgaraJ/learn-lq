'use client';

import { useEffect } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

import { LMSLogo } from '@/components/ui/LMSLogo';
import { Button, Card } from '@/components/ui';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="relative z-10 flex min-h-screen items-center justify-center p-6 text-text">
      <div className="w-full max-w-md space-y-8 text-center animate-panel-in">
        <div className="flex justify-center">
          <LMSLogo size="lg" showTagline />
        </div>

        <Card glow padding="lg" className="space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-cin border border-rose/30 bg-rose/10 text-rose">
            <AlertTriangle size={28} />
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-xl font-extrabold text-text">Something went wrong</h1>
            <p className="text-sm font-medium leading-relaxed text-text2">
              An unexpected error stopped this page from loading. Try again, and if it keeps
              happening, contact your administrator.
            </p>
            {error.digest && (
              <p className="mt-1 text-[11px] font-bold text-text3">
                Reference: <span className="font-mono">{error.digest}</span>
              </p>
            )}
          </div>

          <Button className="w-full" onClick={() => reset()}>
            <RotateCw size={14} />
            Try again
          </Button>
        </Card>
      </div>
    </main>
  );
}
