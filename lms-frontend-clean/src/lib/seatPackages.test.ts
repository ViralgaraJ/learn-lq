import { describe, expect, it } from 'vitest';

import { packageNote, packageSeatsLine } from './seatPackages';

describe('seat package text (S3)', () => {
  it('describes the seats from the number itself', () => {
    expect(packageSeatsLine(100)).toBe('Room for 100 more employees.');
    expect(packageSeatsLine(1000)).toBe('Room for 1,000 more employees.');
    expect(packageSeatsLine(1)).toBe('Room for 1 more employee.');
  });

  it('drops an old description that only restated (possibly wrong) seats', () => {
    expect(packageNote('Room for 25 more employees.')).toBeNull();
    expect(packageNote('room for 250 more employees')).toBeNull();
    expect(packageNote('   ')).toBeNull();
    expect(packageNote(null)).toBeNull();
  });

  it('keeps a real note', () => {
    expect(packageNote('Billed yearly; includes onboarding.')).toBe('Billed yearly; includes onboarding.');
  });
});
