import { describe, expect, it } from 'vitest';

import {
  SESSION_END_MESSAGES, decodeSessionLimit, decodeSignInNotice, decodeThrottled, encodeSessionLimit, encodeSignInNotice,
  sessionEndedUrl,
} from './deviceSession';

describe('device-limit error round-trip', () => {
  const payload = {
    message: "You're already signed in on another device.",
    mode: 'SIGN_OUT_OLDEST' as const,
    maxDevices: 1,
    devices: [{ id: 'a1', deviceLabel: 'Chrome on Windows', ip: '10.0.0.1', lastSeenAt: '2026-09-24T04:00:00Z' }],
    signOutCount: 1,
    suggestedSessionIds: ['a1'],
  };

  it('decodes what the server encoded', () => {
    expect(decodeSessionLimit(encodeSessionLimit(payload))).toEqual(payload);
  });

  it('ignores ordinary sign-in errors', () => {
    expect(decodeSessionLimit('CredentialsSignin')).toBeNull();
    expect(decodeSessionLimit(undefined)).toBeNull();
    expect(decodeSessionLimit('SESSION_LIMIT:{not json')).toBeNull();
  });
});

describe('session-ended redirect', () => {
  it('carries the reason and defaults to EXPIRED', () => {
    expect(sessionEndedUrl('LIMIT_EVICTED')).toBe('/auth/session-ended?reason=LIMIT_EVICTED');
    expect(sessionEndedUrl(null)).toBe('/auth/session-ended?reason=EXPIRED');
  });

  it('has a message for every backend revoke reason', () => {
    for (const r of ['LOGOUT', 'REPLACED', 'LIMIT_EVICTED', 'SIGNED_OUT_ELSEWHERE', 'ADMIN',
      'PASSWORD_CHANGED', 'ACCOUNT_CHANGED', 'REUSE_DETECTED', 'EXPIRED']) {
      expect(SESSION_END_MESSAGES[r]).toBeTruthy();
    }
  });
});

describe('sign-in notice round-trip', () => {
  it('carries the server message and is not mistaken for other errors', () => {
    const encoded = encodeSignInNotice('Your account has been deactivated. Please contact your HR team.');
    expect(decodeSignInNotice(encoded)).toBe('Your account has been deactivated. Please contact your HR team.');
    expect(decodeThrottled(encoded)).toBeNull();
    expect(decodeSessionLimit(encoded)).toBeNull();
    expect(decodeSignInNotice('CredentialsSignin')).toBeNull();
  });
});
