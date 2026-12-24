import { describe, expect, it } from 'vitest';

import { businessDateLabel, greeting } from './businessTime';

describe('greeting in Sri Lanka time (H1)', () => {
  it('says good afternoon at 1:51 PM in Colombo, whatever zone the server runs in', () => {
    // 1:51 PM in Colombo (UTC+5:30) is 08:21 UTC: a UTC server used to say "Good morning".
    expect(greeting(new Date('2026-12-24T08:21:00Z'))).toBe('Good afternoon');
  });
  it('switches at noon and 6 PM Colombo time', () => {
    expect(greeting(new Date('2026-12-24T06:29:00Z'))).toBe('Good morning'); // 11:59
    expect(greeting(new Date('2026-12-24T06:30:00Z'))).toBe('Good afternoon'); // 12:00
    expect(greeting(new Date('2026-12-24T12:30:00Z'))).toBe('Good evening'); // 18:00
  });
  it('dates the page by the Colombo calendar day', () => {
    // 20:00 UTC on the 24th is already the 25th in Colombo.
    expect(businessDateLabel(new Date('2026-12-24T20:00:00Z'))).toBe('Friday, December 25, 2026');
  });
});
