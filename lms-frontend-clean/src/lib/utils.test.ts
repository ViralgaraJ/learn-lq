import { describe, it, expect } from 'vitest';

import { cn, csvCell, formatDuration, getProgressColor, truncate } from './utils';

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
