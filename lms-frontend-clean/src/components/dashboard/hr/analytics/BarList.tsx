'use client';

export interface BarListRow {
  key: string;
  label: string;
  value: number;
}

/**
 * Phone layout for a horizontal bar chart: each label on its own line above its bar, with
 * the value printed, so long series and quiz names never get cut off or squeezed.
 */
export function BarList({ rows, color, max = 100, suffix = '%', label }: {
  rows: BarListRow[];
  color: string;
  max?: number;
  suffix?: string;
  /** Accessible name for the list, e.g. the chart title. */
  label: string;
}) {
  return (
    <ul aria-label={label} className="space-y-3">
      {rows.map((r) => {
        const width = max > 0 ? Math.min(100, Math.max(0, (r.value / max) * 100)) : 0;
        return (
          <li key={r.key}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-[12.5px] font-semibold leading-snug text-text2">{r.label}</span>
              <span className="shrink-0 text-[12.5px] font-bold tabular-nums text-text">{r.value}{suffix}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-border" aria-hidden>
              <div className="h-full rounded-full" style={{ width: `${width}%`, background: color }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
