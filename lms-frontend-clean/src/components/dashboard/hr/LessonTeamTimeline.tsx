import { Badge } from '@/components/ui';
import type { LessonTeamRow } from '@/data/analytics';
import { cn } from '@/lib/utils';

/** One lesson's team state, most urgent first. */
function LessonBadge({ row }: { row: LessonTeamRow }) {
  if (row.total === 0) return <Badge tone="neutral">No learners</Badge>;
  if (row.overdue > 0) return <Badge tone="rose" dot>{row.overdue} overdue</Badge>;
  if (row.done === row.total) return <Badge tone="teal">All done</Badge>;
  if (row.notReleased === row.total) return <Badge tone="neutral">Not released</Badge>;
  return <Badge tone="cyan">In progress</Badge>;
}

/**
 * Each lesson with how many of the team have finished it and how many are overdue on it.
 * Every employee is measured on their own release schedule, so this agrees with the
 * roster, analytics, notifications and deadline emails.
 */
export function LessonTeamTimeline({ rows, className }: { rows: LessonTeamRow[]; className?: string }) {
  return (
    <div className={className}>
      <div className="mb-2.5 flex items-center justify-between text-[10.5px] font-extrabold uppercase tracking-wider text-text3">
        <span>Lesson</span>
        <span>Team</span>
      </div>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.position} className="grid grid-cols-[1fr_auto] items-center gap-3 sm:grid-cols-[1fr_auto_auto]">
            <span className="truncate text-[12.5px] font-semibold text-text2">
              <span className="mr-2 font-display text-[11px] font-extrabold text-text3">{row.position}</span>{row.title}
            </span>
            <span className={cn('hidden text-[11.5px] font-bold tabular-nums sm:inline',
              row.total > 0 && row.done === row.total ? 'text-teal' : 'text-text3')}>
              {row.done}/{row.total} done
            </span>
            <span className="flex w-[104px] justify-end"><LessonBadge row={row} /></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
