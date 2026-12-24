import { describe, expect, it } from 'vitest';
import { announcedInTime, bannerNotices, formatDowntime, formatPercent, uptimeTone, type PublicStatus, type StatusNotice } from './status';

const notice = (over: Partial<StatusNotice>): StatusNotice => ({
  id: 'n', kind: 'INCIDENT', impact: 'DEGRADED', title: 't', message: 'm', startsAt: '2026-12-24T10:00:00Z',
  excludedFromSla: false, createdAt: '2026-12-24T10:00:00Z', updates: [], ...over,
});

describe('formatPercent', () => {
  it('shows two decimals and never rounds up to 100%', () => {
    expect(formatPercent(100)).toBe('100%');
    expect(formatPercent(99.306)).toBe('99.3%');
    expect(formatPercent(99.999)).toBe('99.99%');
    expect(formatPercent(40)).toBe('40%');
    expect(formatPercent(null)).toBe('No data');
    expect(formatPercent(undefined)).toBe('No data');
  });
});

describe('uptimeTone', () => {
  it('compares against the 99.5% target', () => {
    expect(uptimeTone(100)).toBe('good');
    expect(uptimeTone(99.5)).toBe('good');
    expect(uptimeTone(99.2)).toBe('warn');
    expect(uptimeTone(97)).toBe('bad');
    expect(uptimeTone(null)).toBe('none');
  });
});

describe('formatDowntime', () => {
  it('reads as a short phrase', () => {
    expect(formatDowntime(0)).toBe('No downtime');
    expect(formatDowntime(1)).toBe('1 minute down');
    expect(formatDowntime(45)).toBe('45 minutes down');
    expect(formatDowntime(75)).toBe('1 h 15 min down');
    expect(formatDowntime(120)).toBe('2 h down');
  });
});

describe('bannerNotices', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  it('shows what is happening now and maintenance starting within two days', () => {
    const status = {
      active: [notice({ id: 'a' })],
      upcoming: [
        notice({ id: 'soon', kind: 'MAINTENANCE', impact: undefined, startsAt: '2026-12-25T20:00:00Z' }),
        notice({ id: 'later', kind: 'MAINTENANCE', impact: undefined, startsAt: '2026-12-30T20:00:00Z' }),
      ],
    } as Pick<PublicStatus, 'active' | 'upcoming'>;
    expect(bannerNotices(status, now).map((n) => n.id)).toEqual(['a', 'soon']);
  });

  it('is empty without a status', () => {
    expect(bannerNotices(null, now)).toEqual([]);
  });
});

describe('announcedInTime', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  it('is true only when maintenance starts at least 48 hours from now', () => {
    expect(announcedInTime('2026-12-26T12:00:00Z', now)).toBe(true);
    expect(announcedInTime('2026-12-26T11:59:00Z', now)).toBe(false);
    expect(announcedInTime('', now)).toBe(false);
  });
});
