import { describe, expect, it } from 'vitest';
import { departmentCountLabel } from './HREmployeesClient';

describe('departmentCountLabel (H8)', () => {
  it('says "1 department", not "1 departments"', () => {
    expect(departmentCountLabel(1)).toBe('1 department');
    expect(departmentCountLabel(0)).toBe('0 departments');
    expect(departmentCountLabel(3)).toBe('3 departments');
  });
});
