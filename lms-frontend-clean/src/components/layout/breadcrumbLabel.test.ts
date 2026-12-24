import { describe, expect, it } from 'vitest';
import { tabTitleFor } from './BreadcrumbLabel';

describe('tabTitleFor (H7)', () => {
  it("names the tab after the employee, in the site's title format", () => {
    expect(tabTitleFor('Mike Perera')).toBe('Mike Perera | Spaize Trans');
  });
});
