'use client';

import { useState } from 'react';
import { Star } from 'lucide-react';

import { cn } from '@/lib/utils';

export const RATING_LABELS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'] as const;

/** Read-only stars for a 1–5 rating (half stars are rounded). */
export function Stars({ value, size = 14, className }: { value: number; size?: number; className?: string }) {
  const rounded = Math.round(value);
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} role="img" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          className={n <= rounded ? 'fill-gold text-gold' : 'fill-transparent text-text3/40'}
          strokeWidth={1.8}
          aria-hidden
        />
      ))}
    </span>
  );
}

/**
 * Keyboard-accessible 1–5 star picker (a radio group: arrows move, Space/Enter or click
 * picks). `optional` adds a way to clear it.
 */
export function StarInput({ label, value, onChange, size = 26, optional, disabled, error }: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  size?: number;
  optional?: boolean;
  disabled?: boolean;
  error?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  const pick = (n: number) => { if (!disabled) onChange(n); };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div
          role="radiogroup"
          aria-label={label}
          className={cn('inline-flex items-center gap-1', disabled && 'opacity-60')}
          onMouseLeave={() => setHover(null)}
        >
          {[1, 2, 3, 4, 5].map((n) => {
            const checked = value === n;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={`${n} star${n === 1 ? '' : 's'} — ${RATING_LABELS[n - 1]}`}
                tabIndex={checked || (value === null && n === 1) ? 0 : -1}
                disabled={disabled}
                onMouseEnter={() => !disabled && setHover(n)}
                onClick={() => pick(n)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); pick(Math.min(5, (value ?? 0) + 1)); }
                  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); pick(Math.max(1, (value ?? 2) - 1)); }
                }}
                className="rounded-md p-0.5 outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-gold/50"
              >
                <Star
                  size={size}
                  strokeWidth={1.6}
                  className={cn('transition-colors', n <= shown ? 'fill-gold text-gold' : 'fill-transparent text-text3/50')}
                />
              </button>
            );
          })}
        </div>
        <span className="min-w-[72px] text-[12.5px] font-bold text-text2" aria-live="polite">
          {shown ? RATING_LABELS[shown - 1] : optional ? 'Optional' : ''}
        </span>
        {optional && value !== null && !disabled && (
          <button type="button" onClick={() => onChange(null)} className="text-[11.5px] font-bold text-text3 hover:text-text2">
            Clear
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-[12px] font-bold text-rose">{error}</p>}
    </div>
  );
}
