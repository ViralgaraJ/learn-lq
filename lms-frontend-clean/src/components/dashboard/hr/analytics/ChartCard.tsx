'use client';

import { ResponsiveContainer } from 'recharts';

import { Badge, Card } from '@/components/ui';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  /** Flag charts backed by simulated data until the backend lands. */
  demo?: boolean;
  /** Chart pixel height (ResponsiveContainer width is 100%). */
  height?: number;
  children: React.ReactElement;
  className?: string;
}

export function ChartCard({ title, subtitle, demo, height = 260, children, className }: ChartCardProps) {
  return (
    <Card padding="lg" className={className}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-[15px] font-extrabold text-text">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[12px] font-medium text-text3">{subtitle}</p>}
        </div>
        {demo && <Badge tone="amber">Demo data</Badge>}
      </div>
      <ResponsiveContainer width="100%" height={height}>
        {children}
      </ResponsiveContainer>
    </Card>
  );
}
