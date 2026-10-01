import { cn } from '@/lib/utils';

export interface ProgressRingProps {
  /** 0–100. */
  value: number;
  /** Diameter in px. */
  size?: number;
  stroke?: number;
  className?: string;
}

let gradientSeq = 0;

/**
 * Circular progress ring with aurora gradient stroke — maps to reference `.rw`.
 */
export function ProgressRing({ value, size = 64, stroke = 5, className }: ProgressRingProps) {
  const pct = Math.max(0, Math.min(100, value));
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (pct / 100) * circumference;
  // Stable-ish unique id per instance (module-scoped counter; fine for client render).
  const gradId = `ring-grad-${gradientSeq++}`;

  return (
    <div className={cn('relative flex-shrink-0', className)} style={{ width: size, height: size }}>
      {/* The glow is a CSS filter on the whole <svg> with overflow visible. A filter on the
          circle itself gets clipped to a square (SVG filter region / viewport edge). */}
      <svg
        width={size}
        height={size}
        className="-rotate-90 overflow-visible"
        style={{ filter: 'drop-shadow(0 0 4px rgba(56,182,255,0.45))' }}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#38B6FF" />
            <stop offset="55%" stopColor="#9B6CFF" />
            <stop offset="100%" stopColor="#00DCA0" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(56,182,255,0.18)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-1000 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center font-display text-sm font-extrabold text-cyan glow-text-cyan">
        {pct}%
      </div>
    </div>
  );
}
