'use client';

import { useEffect } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

import { Button, Card } from '@/components/ui';

interface DashboardErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Errors in a dashboard page render inside the app shell, so the top bar and the
 * navigation stay available (the root error page has neither).
 */
export default function DashboardError({ error, reset }: DashboardErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex justify-center py-10">
      <Card glow padding="lg" className="w-full max-w-md space-y-5 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-cin border border-rose/30 bg-rose/10 text-rose">
          <AlertTriangle size={28} />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-xl font-extrabold text-text">Something went wrong</h1>
          <p className="text-sm font-medium leading-relaxed text-text2">
            This page couldn&apos;t be loaded. Try again, or use the menu to go somewhere else.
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
  );
}
