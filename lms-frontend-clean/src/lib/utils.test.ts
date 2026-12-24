import { afterAll, describe, it, expect } from 'vitest';

import { addDaysToDate, cn, csvCell, formatDuration, getProgressColor, truncate, formatDate, formatDateTime } from './utils';

describe('cn', () => {
  it('merges truthy class names and drops falsy ones', () => {
    expect(cn('a', false && 'b', 'c')).toBe('a c');
  });
});

describe('formatDuration', () => {
  it('renders m:ss with zero-padded seconds', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(600)).toBe('10:00');
  });
});

describe('getProgressColor', () => {
  it('maps percentages to tonal buckets', () => {
    expect(getProgressColor(90)).toBe('bg-accent');
    expect(getProgressColor(60)).toBe('bg-accent-light');
    expect(getProgressColor(30)).toBe('bg-amber2-light');
    expect(getProgressColor(10)).toBe('bg-danger');
  });
});

describe('truncate', () => {
  it('leaves short strings untouched', () => {
    expect(truncate('hi', 5)).toBe('hi');
  });
  it('adds an ellipsis when over the limit', () => {
    expect(truncate('hello world', 5)).toBe('hello…');
  });
});

describe('csvCell', () => {
  it('quotes text and doubles inner quotes', () => {
    expect(csvCell('Jane "JJ" Doe')).toBe('"Jane ""JJ"" Doe"');
  });

  it('defuses text that a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("http://x","click")')).toBe('"\'=HYPERLINK(""http://x"",""click"")"');
    for (const lead of ['+', '-', '@', '\t', '\r']) {
      expect(csvCell(`${lead}1`).startsWith(`"'${lead}`)).toBe(true);
    }
  });

  it('leaves numbers (including negative ones) and ordinary text alone', () => {
    expect(csvCell(-5)).toBe('"-5"');
    expect(csvCell(42)).toBe('"42"');
    expect(csvCell('Engineering')).toBe('"Engineering"');
  });

  it('writes null and undefined as an empty cell', () => {
    expect(csvCell(null)).toBe('""');
    expect(csvCell(undefined)).toBe('""');
  });
});

describe('addDaysToDate', () => {
  const zones = ['Asia/Colombo', 'America/New_York', 'UTC'];
  const original = process.env.TZ;
  afterAll(() => { process.env.TZ = original; });

  for (const zone of zones) {
    it(`keeps the calendar day in ${zone}`, () => {
      process.env.TZ = zone;
      // A course's start = program start + 7 days per phase after the first.
      expect(addDaysToDate('2026-10-03', 0)).toBe('2026-10-03');
      expect(addDaysToDate('2026-10-03', 7)).toBe('2026-10-10');
      expect(addDaysToDate('2026-10-28', 7)).toBe('2026-11-04');
    });
  }
});

describe('one date format (A10)', () => {
  it('formatDate never uses the browser locale ("28/10/2026")', () => {
    expect(formatDate('2026-10-28')).toBe('Oct 28, 2026');
  });
  it('formatDateTime adds the time in the same style', () => {
    const local = new Date(2026, 11, 22, 18, 50).toISOString();
    expect(formatDateTime(local)).toBe('Dec 22, 2026, 6:50 PM');
  });
});
