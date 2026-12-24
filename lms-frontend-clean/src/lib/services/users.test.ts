import { describe, expect, it } from 'vitest';
import { userPageQueryString } from './users';

describe('userPageQueryString', () => {
  it('sends only the filters that are set, with a 0-based page', () => {
    expect(userPageQueryString({ page: 0, size: 25 })).toBe('?page=0&size=25');
    expect(userPageQueryString({ q: '  nadee ', tab: 'REQUESTS', role: 'HR', companyId: 'c1', sort: 'NAME', page: 2, size: 25 }))
      .toBe('?q=nadee&tab=REQUESTS&role=HR&companyId=c1&sort=NAME&page=2&size=25');
  });

  it('drops the "ALL" choices and a blank search', () => {
    expect(userPageQueryString({ q: '   ', tab: 'ALL', role: 'ALL', companyId: 'ALL', page: 0, size: 10 }))
      .toBe('?page=0&size=10');
  });

  it('encodes search text', () => {
    expect(userPageQueryString({ q: 'a&b c', page: 0, size: 10 })).toBe('?q=a%26b+c&page=0&size=10');
  });
});
