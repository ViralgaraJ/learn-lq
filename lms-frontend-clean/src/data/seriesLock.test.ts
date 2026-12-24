import { describe, expect, it } from 'vitest';
import { seriesLockedReason } from './courses';

describe('seriesLockedReason (E2)', () => {
  const now = new Date(2026, 11, 24, 15, 0);
  it('a series waiting on the previous one says so', () => {
    expect(seriesLockedReason(null, now)).toBe('Opens when you finish the previous series');
  });
  it('a series that opens later gives the date', () => {
    expect(seriesLockedReason('2027-03-02', now)).toBe('Opens on March 2, 2027');
  });
  it('a series open today or earlier is not locked', () => {
    expect(seriesLockedReason('2026-12-24', now)).toBeUndefined();
    expect(seriesLockedReason('2026-11-01', now)).toBeUndefined();
  });
  it('claims nothing when the start is unknown', () => {
    expect(seriesLockedReason(undefined, now)).toBeUndefined();
  });
});
