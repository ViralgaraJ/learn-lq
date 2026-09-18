import { cn } from '@/lib/utils';

export type BadgeTone = 'cyan' | 'violet' | 'teal' | 'rose' | 'amber' | 'neutral';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** Leading status dot (blinks when tone is teal/rose for "live" feel). */
  dot?: boolean;
}

const TONES: Record<BadgeTone, { wrap: string; dot: string }> = {
  cyan:    { wrap: 'bg-cyan-dim text-cyan border-cyan/30',        dot: 'bg-cyan' },
  violet:  { wrap: 'bg-violet-dim text-violet border-violet/30',  dot: 'bg-violet' },
  teal:    { wrap: 'bg-teal-dim text-teal border-teal/30',        dot: 'bg-teal' },
  rose:    { wrap: 'bg-rose/10 text-rose border-rose/30',         dot: 'bg-rose' },
  amber:   { wrap: 'bg-amber/10 text-amber border-amber/30',      dot: 'bg-amber' },
  neutral: { wrap: 'bg-white/5 text-text2 border-border',         dot: 'bg-text3' },
};

/**
 * Inline status pill — maps to reference `.badge / .stag / .lt / .live`.
 */
export function Badge({ tone = 'neutral', dot = false, className, children, ...props }: BadgeProps) {
  const t = TONES[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5',
        'text-[10.5px] font-bold uppercase tracking-wider whitespace-nowrap',
        t.wrap,
        className,
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn('h-1.5 w-1.5 rounded-full animate-blink', t.dot)}
          style={{ boxShadow: '0 0 6px currentColor' }}
        />
      )}
      {children}
    </span>
  );
}
