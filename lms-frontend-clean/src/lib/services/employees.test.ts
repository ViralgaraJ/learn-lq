import { describe, expect, it } from 'vitest';
import { employeePageQueryString } from './employees';

describe('employeePageQueryString', () => {
  it('sends only the filters that are set, with a 0-based page', () => {
    expect(employeePageQueryString({ page: 0, size: 10 })).toBe('?page=0&size=10');
    expect(employeePageQueryString({ q: ' ana ', tab: 'PENDING', department: 'Sales & Ops', sort: 'PROGRESS', page: 3, size: 10 }))
      .toBe('?q=ana&tab=PENDING&department=Sales+%26+Ops&sort=PROGRESS&page=3&size=10');
  });

  it('drops the "ALL" choices and a blank search', () => {
    expect(employeePageQueryString({ q: '  ', tab: 'ALL', department: 'ALL', page: 0, size: 10 })).toBe('?page=0&size=10');
  });
});
