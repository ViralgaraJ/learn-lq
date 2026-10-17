import { describe, expect, it } from 'vitest';

import { hasSupportContact, supportMailto, telHref } from './support';

describe('telHref', () => {
  it('keeps only the digits and a leading plus', () => {
    expect(telHref('+94 (11) 234-5678')).toBe('tel:+94112345678');
    expect(telHref('011 234 5678')).toBe('tel:0112345678');
  });
});

describe('hasSupportContact', () => {
  it('needs a phone or an email', () => {
    expect(hasSupportContact(null)).toBe(false);
    expect(hasSupportContact({ note: 'Call us' })).toBe(false);
    expect(hasSupportContact({ hotlinePhone: '+94 11 234 5678' })).toBe(true);
    expect(hasSupportContact({ supportEmail: 'help@acme.com' })).toBe(true);
  });
});

describe('supportMailto', () => {
  it('fills in the subject and who is asking, encoded', () => {
    const href = supportMailto('help@acme.com', { name: 'Sarah Perera', email: 'sarah@acme.com', role: 'Employee' });
    expect(href.startsWith('mailto:help@acme.com?subject=')).toBe(true);
    const params = new URLSearchParams(href.split('?')[1]);
    expect(params.get('subject')).toBe('Support request from Sarah Perera');
    const body = params.get('body')!;
    expect(body).toContain('Name: Sarah Perera');
    expect(body).toContain('Account email: sarah@acme.com');
    expect(body).toContain('Role: Employee');
    expect(body).toContain('What happened:');
  });

  it('works without knowing who is asking', () => {
    const params = new URLSearchParams(supportMailto('help@acme.com').split('?')[1]);
    expect(params.get('subject')).toBe('Support request');
    expect(params.get('body')).not.toContain('Name:');
  });
});
