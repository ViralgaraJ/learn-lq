'use client';

import { ResponsiveContainer } from 'recharts';

import { Badge, Card } from '@/components/ui';
import { useCompactCharts } from './useCompactCharts';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  /** Flag charts backed by simulated data until the backend lands. */
  demo?: boolean;
  /** Chart pixel height (ResponsiveContainer width is 100%). */
  height?: number;
  /** Phone-width charts; defaults to `height`. */
  compactHeight?: number;
  children: React.ReactElement;
  /** Shown instead of the chart on phone-width screens (e.g. a BarList). */
  compact?: React.ReactNode;
  className?: string;
  /** When true, shows a "no data" placeholder instead of the chart. */
  empty?: boolean;
}

export function ChartCard({ title, subtitle, demo, height = 260, compactHeight, children, compact, className, empty }: ChartCardProps) {
  const small = useCompactCharts();
  const h = small && compactHeight ? compactHeight : height;
  return (
    <Card padding="none" className={`min-w-0 p-4 sm:p-6 ${className ?? ''}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-[15px] font-extrabold text-text">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[12px] font-medium text-text3">{subtitle}</p>}
        </div>
        {demo && <Badge tone="amber" className="shrink-0">Demo data</Badge>}
      </div>
      {empty ? (
        <div
          style={{ height: h }}
          className="flex items-center justify-center rounded-cin border border-dashed border-border text-[12.5px] font-semibold text-text3"
        >
          No data for this selection
        </div>
      ) : small && compact ? (
        compact
      ) : (
        <ResponsiveContainer width="100%" height={h}>
          {children}
        </ResponsiveContainer>
      )}
    </Card>
  );
}
