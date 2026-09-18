import { describe, it, expect } from 'vitest';

import { cn, formatDuration, getProgressColor, truncate } from './utils';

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
