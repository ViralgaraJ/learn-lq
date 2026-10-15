'use client';

import { AlertCircle, RotateCcw } from 'lucide-react';

import { Button, Card } from '@/components/ui';

/** "Rewatch 2 of 3" while watching a finished lesson again under a limit. */
export function rewatchNote(limit: number | null | undefined, used: number): string | undefined {
  return limit != null && used > 0 ? `Rewatch ${Math.min(used, limit)} of ${limit}` : undefined;
}

/**
 * Shown instead of the player for a finished lesson that has a rewatch limit: watching it
 * again uses one up, so it's the learner's choice, not something opening the page does.
 */
export function RewatchPrompt({ limit, used, starting, error, onStart }: {
  limit: number;
  used: number;
  starting: boolean;
  error?: string | null;
  onStart: () => void;
}) {
  const left = Math.max(limit - used, 0);
  return (
    <Card padding="lg" className="flex flex-col items-center gap-4 p-10 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-cin border border-teal/30 bg-teal/10 text-teal">
        <RotateCcw size={28} />
      </div>
      <div className="space-y-1">
        <p className="font-display text-xl font-extrabold tracking-tight text-text">You&apos;ve finished this lesson</p>
        <p className="max-w-md text-sm font-medium leading-relaxed text-text2">
          You can watch it again {left} more {left === 1 ? 'time' : 'times'} ({limit} allowed). Starting it uses one;
          coming back to it soon after doesn&apos;t use another.
        </p>
      </div>
      <Button onClick={onStart} loading={starting} disabled={starting}><RotateCcw size={14} /> Watch again</Button>
      {error && (
        <p role="alert" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-rose">
          <AlertCircle size={14} />{error}
        </p>
      )}
    </Card>
  );
}
