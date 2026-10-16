import type { BadgeTone } from '@/components/ui';
import type { FeedbackStatus } from '@/lib/services';

/** How a feedback's status reads in the admin queue. */
export const ADMIN_STATUS: Record<FeedbackStatus, { label: string; tone: BadgeTone }> = {
  NEW: { label: 'New', tone: 'amber' },
  REVIEWED: { label: 'Read', tone: 'violet' },
  REPLIED: { label: 'Replied', tone: 'teal' },
};
