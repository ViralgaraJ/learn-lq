import { describe, it, expect } from 'vitest';

import { formatMinutes, parseMinutes } from './CourseFormClient';

describe('parseMinutes', () => {
  it('reads the ways people write lesson lengths', () => {
    expect(parseMinutes('12 min')).toBe(12);
    expect(parseMinutes('12m')).toBe(12);
    expect(parseMinutes('90 minutes')).toBe(90);
    expect(parseMinutes('1h 30m')).toBe(90);
    expect(parseMinutes('1.5h')).toBe(90);
    expect(parseMinutes('2 hours')).toBe(120);
    expect(parseMinutes('45')).toBe(45);
    expect(parseMinutes('12:30')).toBe(12.5);
    expect(parseMinutes('1:05:00')).toBe(65);
  });

  it('rejects text it cannot read', () => {
    expect(parseMinutes('')).toBeNull();
    expect(parseMinutes('soon')).toBeNull();
    expect(parseMinutes('12 min abc')).toBeNull();
  });
});

describe('formatMinutes', () => {
  it('formats totals the way the course header shows them', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(60)).toBe('1h');
    expect(formatMinutes(200)).toBe('3h 20m');
  });
});
