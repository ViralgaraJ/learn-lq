import { AlertOctagon, CheckCircle2, Clock4, Lock } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Badge, type BadgeTone } from './Badge';
import type { SectionStatus, SectionTiming } from '@/data/courses';

export interface SectionStatusBadgeProps {
  timing: Pick<
    SectionTiming,
    'status' | 'unlockAt' | 'deadlineAt' | 'daysUntilDeadline' | 'daysUntilUnlock' | 'daysOverdue'
  >;
  className?: string;
}

const TONE: Record<SectionStatus, BadgeTone> = {
  done: 'teal',
  active: 'amber',
  overdue: 'rose',
  locked: 'neutral',
};

const ICON: Record<SectionStatus, LucideIcon> = {
  done: CheckCircle2,
  active: Clock4,
  overdue: AlertOctagon,
  locked: Lock,
};

function shortDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function labelFor(timing: SectionStatusBadgeProps['timing']): string {
  switch (timing.status) {
    case 'done':
      return 'Done';
    case 'active': {
      const d = timing.daysUntilDeadline ?? 0;
      if (d === 0) return 'Due today';
      if (d === 1) return 'Due tomorrow';
      return `Due in ${d}d`;
    }
    case 'overdue': {
      const d = timing.daysOverdue ?? 0;
      if (d <= 0) return 'Overdue';
      if (d === 1) return '1 day overdue';
      return `${d} days overdue`;
    }
    case 'locked':
      return `Unlocks ${shortDate(timing.unlockAt)}`;
  }
}

/**
 * Status pill for a single course section — reused in the course player,
 * the right rail, sidebar, and HR analytics tables.
 */
export function SectionStatusBadge({ timing, className }: SectionStatusBadgeProps) {
  const Icon = ICON[timing.status];
  return (
    <Badge tone={TONE[timing.status]} className={className}>
      <Icon size={11} strokeWidth={2.4} />
      {labelFor(timing)}
    </Badge>
  );
}
