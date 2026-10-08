import type { AlertSummary } from '@/lib/services/notifications';

/** One summary line in the HR / admin bell. */
export interface DigestItem {
  /** Changes once a day, so each summary counts as one new notification per day. */
  id: string;
  kind: 'overdue' | 'due-soon';
  title: string;
  body: string;
  meta: string;
}

const fmt = (n: number) => n.toLocaleString('en-US');
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

/**
 * The bell's deadline items for HR and admins: at most one overdue and one due-soon summary,
 * whatever the organisation's size. The per-person list stays on the Notifications page.
 */
export function digestItems(s: AlertSummary): DigestItem[] {
  const items: DigestItem[] = [];
  if (s.overdueLessons > 0) {
    const worst = s.topGroups.slice(0, 3).map((g) => `${g.name} (${fmt(g.overdueEmployees)})`).join(', ');
    const fresh = s.newlyOverdueLessons > 0 ? ` · ${fmt(s.newlyOverdueLessons)} new today` : '';
    items.push({
      id: `digest-overdue-${s.asOf}`,
      kind: 'overdue',
      title: `${plural(s.overdueEmployees, 'employee')} behind on lessons`,
      body: worst ? `Most behind: ${worst}` : 'Open the list to follow up.',
      meta: `${plural(s.overdueLessons, 'overdue lesson')}${fresh}`,
    });
  }
  if (s.dueSoonLessons > 0) {
    items.push({
      id: `digest-due-soon-${s.asOf}`,
      kind: 'due-soon',
      title: `${plural(s.dueSoonEmployees, 'employee')} with lessons due soon`,
      body: `Due within the next ${plural(s.dueSoonDays, 'day')}.`,
      meta: plural(s.dueSoonLessons, 'lesson'),
    });
  }
  return items;
}
