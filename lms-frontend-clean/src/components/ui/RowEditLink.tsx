import Link from 'next/link';
import { ChevronRight, Pencil } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface RowEditLinkProps {
  href: string;
  /** What is being edited, for screen readers ("Edit Leadership Skills"). */
  label: string;
  className?: string;
}

/**
 * The labelled "Edit" action at the end of a table row. Clicking the row itself opens
 * the item's details, so editing is always an explicit, named action and never a
 * surprise. Stops the click from also opening the row's details.
 */
export function RowEditLink({ href, label, className }: RowEditLinkProps) {
  return (
    <Link
      href={href}
      aria-label={`Edit ${label}`}
      title={`Edit ${label}`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-cin border border-border bg-cyan-dimmer px-3 text-xs font-bold text-text2',
        'transition-colors hover:border-border2 hover:bg-cyan-dim hover:text-cyan',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/40',
        className,
      )}
    >
      <Pencil size={13} /> Edit
    </Link>
  );
}

/**
 * Pins a table's last column to the right edge, so row actions stay in view when a wide
 * table scrolls sideways. The row needs the `group` class. The backgrounds are opaque
 * versions of the card surface, plain and hovered, so scrolled cells don't show through.
 */
export const STICKY_ACTIONS =
  'sticky right-0 z-[1] bg-[#0C1221] shadow-[-14px_0_14px_-14px_rgba(0,0,0,0.9)] transition-colors group-hover:bg-[#0F1D31] group-focus-visible:bg-[#0F1D31]';

/** The last cell of a clickable row: the "Edit" action, plus an arrow showing the row opens details. */
export function RowActionsCell({ href, label }: { href: string; label: string }) {
  return (
    <td className={cn('px-5 py-3.5', STICKY_ACTIONS)}>
      <div className="flex items-center justify-end gap-2">
        <RowEditLink href={href} label={label} />
        <ChevronRight size={16} className="text-text3" aria-hidden />
      </div>
    </td>
  );
}
