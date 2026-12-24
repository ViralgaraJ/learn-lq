import { describe, expect, it } from 'vitest';

import { isSeriesOpen, weakestOpenSeries } from './analytics';

const row = (slug: string, avg: number, open?: number) => ({ slug, title: slug, shortLabel: 'P', avg, open });

describe('HR "needs attention" series (H2)', () => {
  it('never flags a series nobody has open yet', () => {
    // Personal Productivity: 0% because it's still locked for everyone.
    expect(weakestOpenSeries([row('self-awareness', 62, 2), row('personal-productivity', 0, 0)])).toBeNull();
  });
  it('flags the weakest open series under 50%', () => {
    expect(weakestOpenSeries([row('a', 30, 2), row('b', 10, 1), row('c', 0, 0)])?.slug).toBe('b');
  });
  it('treats a row from an older server (no open count) as open', () => {
    expect(isSeriesOpen(row('a', 0))).toBe(true);
    expect(isSeriesOpen(row('a', 0, 0))).toBe(false);
  });
});
