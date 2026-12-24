import { describe, it, expect } from 'vitest';

import {
  buildHrNotifications, deadlineToAlert, relativeFromHours, relativeFromDate,
  markAllMarker,
  overdueLessonCount,
  syncDeadlineReadState,
  type DeadlineAlert,
} from './notifications';
import type { EmployeeSummary } from './employees';
import { makeEmployee } from '@/test/fixtures';

function summary(over: Partial<EmployeeSummary>): EmployeeSummary {
  return {
    employee: makeEmployee(),
    perCourse: [],
    overallPercent: 0,
    totalOverdue: 0,
    status: 'on-pace',
    ...over,
  };
}

describe('buildHrNotifications', () => {
  it('raises at-risk + overdue alerts for a struggling employee', () => {
    const rows = buildHrNotifications([
      summary({ employee: makeEmployee({ fullName: 'Behind Bob' }), status: 'at-risk', totalOverdue: 4, overallPercent: 20 }),
    ]);
    const types = rows.map((r) => r.type);
    expect(types).toContain('at-risk');
    expect(types).toContain('overdue');   // >= 3 overdue
    expect(rows.some((r) => r.title.includes('Behind Bob'))).toBe(true);
  });

  it('celebrates a completed employee', () => {
    const rows = buildHrNotifications([summary({ status: 'completed-all' })]);
    expect(rows.some((r) => r.type === 'completion')).toBe(true);
  });

  it('always includes a standing system digest and is sorted by recency', () => {
    const rows = buildHrNotifications([]);
    expect(rows.some((r) => r.type === 'system')).toBe(true);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i - 1].hoursAgo).toBeLessThanOrEqual(rows[i].hoursAgo);
    }
  });
});

describe('deadlineToAlert', () => {
  const base: DeadlineAlert = {
    id: 'a1', type: 'overdue', title: 't', body: 'b',
    courseSlug: 'c', courseTitle: 'C', sectionPosition: 1, sectionTitle: 'S',
    daysUntilDeadline: 0,
  };

  it('labels overdue days', () => {
    expect(deadlineToAlert({ ...base, daysUntilDeadline: -3 }).timeLabel).toBe('3d overdue');
  });
  it('labels due today', () => {
    expect(deadlineToAlert({ ...base, type: 'due-soon', daysUntilDeadline: 0 }).timeLabel).toBe('Due today');
  });
  it('labels upcoming days', () => {
    expect(deadlineToAlert({ ...base, type: 'due-soon', daysUntilDeadline: 2 }).timeLabel).toBe('Due in 2d');
  });
  it('preserves the alert type', () => {
    expect(deadlineToAlert({ ...base, type: 'due-soon', daysUntilDeadline: 1 }).type).toBe('due-soon');
  });
});

describe('overdueLessonCount (S1)', () => {
  const a = (over: Partial<DeadlineAlert>): DeadlineAlert => ({
    id: 'x', type: 'overdue', title: 't', body: 'b', courseSlug: 'c', courseTitle: 'C',
    sectionPosition: 3, sectionTitle: 'S', daysUntilDeadline: -43, ...over,
  });
  it('counts every overdue lesson in the series, not one per alert', () => {
    expect(overdueLessonCount([a({ overdueInSeries: 6 })])).toBe(6);
    expect(overdueLessonCount([a({ overdueInSeries: 6 }), a({ overdueInSeries: 2, courseSlug: 'd' })])).toBe(8);
  });
  it('ignores due-soon alerts and treats an older alert without a total as one lesson', () => {
    expect(overdueLessonCount([a({ type: 'due-soon', daysUntilDeadline: 2, overdueInSeries: 0 }), a({})])).toBe(1);
  });
});

describe('relative time', () => {
  it('relativeFromHours', () => {
    expect(relativeFromHours(0)).toBe('just now');
    expect(relativeFromHours(5)).toBe('5h ago');
    expect(relativeFromHours(48)).toBe('2d ago');
  });

  it('relativeFromDate derives hours from an ISO timestamp', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    const threeHoursAgo = new Date(now.getTime() - 3 * 3_600_000).toISOString();
    expect(relativeFromDate(threeHoursAgo, now)).toBe('3h ago');
  });
});

describe('syncDeadlineReadState (H3)', () => {
  const alerts = [{ id: 'a1', type: 'overdue' }, { id: 'a2', type: 'overdue' }, { id: 's1', type: 'due-soon' }];
  const digests = { overdue: 'digest-overdue-2026-12-24', 'due-soon': 'digest-due-soon-2026-12-24' };

  it('leaves the bell digest unread while the page still has unread alerts', () => {
    const out = syncDeadlineReadState(new Set(['a1']), alerts, digests);
    expect(out.has(digests.overdue)).toBe(false);
  });
  it('reads the digest once every alert it covers is read on the page', () => {
    const out = syncDeadlineReadState(new Set(['a1', 'a2']), alerts, digests);
    expect(out.has(digests.overdue)).toBe(true);
    expect(out.has(digests['due-soon'])).toBe(false);
  });
  it("the bell's Mark all read marks the page's alerts read too", () => {
    const out = syncDeadlineReadState(new Set([digests.overdue, markAllMarker(digests.overdue)]), alerts, digests);
    expect(out.has('a1') && out.has('a2')).toBe(true);
    expect(out.has(markAllMarker(digests.overdue))).toBe(false);
    expect(out.has('s1')).toBe(false);
  });
  it('leaves the digest alone while the page has no alerts of that kind', () => {
    const read = new Set([digests.overdue]);
    expect(syncDeadlineReadState(read, [], digests)).toBe(read);
  });
  it('returns the same set when nothing changes', () => {
    const read = new Set(['a1']);
    expect(syncDeadlineReadState(read, alerts, digests)).toBe(read);
  });
});
