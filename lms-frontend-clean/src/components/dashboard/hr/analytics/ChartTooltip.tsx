'use client';

interface TooltipEntry {
  name?: string;
  value?: number | string;
  color?: string;
  fill?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  /** Appended to each value, e.g. "%". */
  suffix?: string;
  /** Turns the axis value into the heading shown, e.g. "P1" into the course title. */
  labelFormatter?: (label: string | number) => string | number;
}

/** Cinematic tooltip matching the panel/border/text tokens. */
export function ChartTooltip({ active, payload, label, suffix = '', labelFormatter }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    // Narrow and wrapping on phones, so it never runs off the chart or the screen.
    <div className="max-w-[min(260px,70vw)] rounded-cin border border-border2 bg-panel2 px-3 py-2 shadow-glow backdrop-blur-lg">
      {label != null && <div className="mb-1 whitespace-normal break-words text-[11px] font-bold uppercase tracking-wider text-text3">{labelFormatter ? labelFormatter(label) : label}</div>}
      <ul className="space-y-0.5">
        {payload.map((p, i) => (
          <li key={i} className="flex items-center gap-2 text-[12px] font-semibold text-text">
            <span className="h-2 w-2 rounded-full" style={{ background: p.color ?? p.fill }} />
            <span className="text-text2">{p.name}:</span>
            <span className="font-bold tabular-nums">{p.value}{suffix}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
