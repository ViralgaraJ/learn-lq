import { describe, expect, it } from 'vitest';

import { userBreakdown } from './CompaniesClient';

describe('userBreakdown (A4)', () => {
  it('names what the total is made of, admins included', () => {
    expect(userBreakdown([{ users: 4, hr: 1, employees: 2 }])).toBe('1 HR · 2 employees · 1 admin');
  });
  it('adds up every company and leaves out admins when there are none', () => {
    expect(userBreakdown([{ users: 3, hr: 1, employees: 2 }, { users: 1, hr: 0, employees: 1 }])).toBe('1 HR · 3 employees');
  });
});
