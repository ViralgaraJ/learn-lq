import { describe, expect, it } from 'vitest';

import { addDepartmentProblem } from './DepartmentsClient';

describe('addDepartmentProblem (A2)', () => {
  it('refuses a new department with no company', () => {
    expect(addDepartmentProblem('Finance', null, 0)).toMatch(/Pick at least one company for Finance/);
  });
  it('refuses adding an existing one to no company', () => {
    expect(addDepartmentProblem('Sales', { name: 'Sales', active: true }, 0)).toBe('Pick at least one company to add Sales to.');
  });
  it('refuses an archived one', () => {
    expect(addDepartmentProblem('Old', { name: 'Old', active: false }, 2)).toMatch(/archived/);
  });
  it('allows a department with at least one company', () => {
    expect(addDepartmentProblem('Finance', null, 1)).toBeNull();
    expect(addDepartmentProblem('Sales', { name: 'Sales', active: true }, 1)).toBeNull();
  });
});
