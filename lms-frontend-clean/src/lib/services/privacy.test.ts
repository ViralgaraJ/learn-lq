import { describe, expect, it } from 'vitest';

import { confirmsName, privacyApi } from './privacy';

describe('confirmsName', () => {
  it('needs the exact name, ignoring spaces around it', () => {
    expect(confirmsName('Acme Corp', 'Acme Corp')).toBe(true);
    expect(confirmsName('  Acme Corp ', 'Acme Corp')).toBe(true);
    expect(confirmsName('acme corp', 'Acme Corp')).toBe(false);
    expect(confirmsName('Acme', 'Acme Corp')).toBe(false);
    expect(confirmsName('   ', '  ')).toBe(false);
  });
});

describe('privacyApi download links', () => {
  it('go through the backend proxy', () => {
    expect(privacyApi.myDataUrl()).toBe('/api/backend/auth/me/data-export');
    expect(privacyApi.userDataUrl('u-1')).toBe('/api/backend/users/u-1/data-export');
    expect(privacyApi.companyDataUrl('c/1')).toBe('/api/backend/companies/c%2F1/data-export');
  });
});
