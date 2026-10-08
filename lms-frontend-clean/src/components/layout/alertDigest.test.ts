import { describe, expect, it } from 'vitest';
import { digestItems } from './alertDigest';
import type { AlertSummary } from '@/lib/services/notifications';

const base: AlertSummary = {
  asOf: '2026-10-08', overdueLessons: 0, overdueEmployees: 0, newlyOverdueLessons: 0,
  dueSoonLessons: 0, dueSoonEmployees: 0, dueSoonDays: 3, groupedBy: 'department', topGroups: [],
};

describe('digestItems', () => {
  it('shows nothing when nobody is behind', () => {
    expect(digestItems(base)).toEqual([]);
  });

  it('sums up a large organisation in two items, however many lessons are late', () => {
    const items = digestItems({
      ...base,
      overdueLessons: 12_430, overdueEmployees: 3_120, newlyOverdueLessons: 45,
      dueSoonLessons: 980, dueSoonEmployees: 702,
      topGroups: [
        { id: 'e', name: 'Engineering', overdueLessons: 4_000, overdueEmployees: 1_200 },
        { id: 's', name: 'Sales', overdueLessons: 2_000, overdueEmployees: 640 },
        { id: 'o', name: 'Ops', overdueLessons: 900, overdueEmployees: 300 },
        { id: 'f', name: 'Finance', overdueLessons: 100, overdueEmployees: 40 },
      ],
    });

    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      id: 'digest-overdue-2026-10-08',
      kind: 'overdue',
      title: '3,120 employees behind on lessons',
      body: 'Most behind: Engineering (1,200), Sales (640), Ops (300)',
      meta: '12,430 overdue lessons · 45 new today',
    });
    expect(items[1]).toEqual({
      id: 'digest-due-soon-2026-10-08',
      kind: 'due-soon',
      title: '702 employees with lessons due soon',
      body: 'Due within the next 3 days.',
      meta: '980 lessons',
    });
  });

  it('uses singular words for one and leaves out "new today" when nothing is new', () => {
    const [overdue] = digestItems({
      ...base, overdueLessons: 1, overdueEmployees: 1,
      topGroups: [{ id: 'a', name: 'Acme', overdueLessons: 1, overdueEmployees: 1 }],
    });
    expect(overdue.title).toBe('1 employee behind on lessons');
    expect(overdue.meta).toBe('1 overdue lesson');
  });

  it('gives each day its own id, so a summary is one new notification per day', () => {
    const summary = { ...base, overdueLessons: 5, overdueEmployees: 2 };
    expect(digestItems(summary)[0].id).not.toBe(digestItems({ ...summary, asOf: '2026-10-09' })[0].id);
    expect(digestItems(summary)[0].id).toBe(digestItems({ ...summary, overdueLessons: 9 })[0].id);
  });
});
