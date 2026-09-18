import { cn } from '@/lib/utils';

export interface ProgressBarProps {
  /** 0–100. */
  value: number;
  className?: string;
}

/**
 * Linear progress bar with aurora gradient fill — maps to reference `.pbt/.pbf`.
 */
export function ProgressBar({ value, className }: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cn('h-2 rounded-full bg-cyan/[0.08] border border-cyan/10 overflow-hidden', className)}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-teal via-cyan to-violet shadow-glow transition-[width] duration-700 ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
