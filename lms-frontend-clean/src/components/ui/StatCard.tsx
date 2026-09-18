import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Card } from './Card';

export type StatTone = 'cyan' | 'violet' | 'teal' | 'amber' | 'rose';

export interface StatCardProps {
  icon: LucideIcon;
  value: string | number;
  label: string;
  hint?: string;
  tone?: StatTone;
  className?: string;
}

const TONES: Record<StatTone, string> = {
  cyan:   'bg-cyan/10 text-cyan',
  violet: 'bg-violet/10 text-violet',
  teal:   'bg-teal/10 text-teal',
  amber:  'bg-amber/10 text-amber',
  rose:   'bg-rose/10 text-rose',
};

/**
 * Dashboard metric tile: icon + value + label + hint.
 */
export function StatCard({ icon: Icon, value, label, hint, tone = 'cyan', className }: StatCardProps) {
  return (
    <Card interactive padding="lg" className={className}>
      <div className={cn('w-11 h-11 rounded-cin-lg flex items-center justify-center mb-4', TONES[tone])}>
        <Icon size={19} strokeWidth={2.2} />
      </div>
      <div className="font-display text-[32px] font-extrabold text-text leading-none tracking-tight">
        {value}
      </div>
      <div className="text-[12.5px] font-semibold text-text2 mt-1.5">{label}</div>
      {hint && <div className="text-[11.5px] font-bold text-text3 mt-2">{hint}</div>}
    </Card>
  );
}
