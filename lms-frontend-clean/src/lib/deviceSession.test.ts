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

describe('MFA sign-in errors', () => {
  it('round-trips a challenge', async () => {
    const { encodeMfaChallenge, decodeMfaChallenge } = await import('./deviceSession');
    const p = { mode: 'ENROLL' as const, mfaToken: 'tok', otpauthUri: 'otpauth://totp/LearnIQ:a%40b?secret=X', secret: 'X' };
    expect(decodeMfaChallenge(encodeMfaChallenge(p))).toEqual(p);
    expect(decodeMfaChallenge(encodeMfaChallenge({ mode: 'VERIFY', mfaToken: 't' }))).toEqual({ mode: 'VERIFY', mfaToken: 't' });
  });

  it('ignores other errors and malformed challenges', async () => {
    const { decodeMfaChallenge, encodeThrottled } = await import('./deviceSession');
    expect(decodeMfaChallenge(encodeThrottled('slow'))).toBeNull();
    expect(decodeMfaChallenge('MFA_CHALLENGE:{not json')).toBeNull();
    expect(decodeMfaChallenge('MFA_CHALLENGE:{"mode":"OTHER","mfaToken":"t"}')).toBeNull();
    expect(decodeMfaChallenge(null)).toBeNull();
  });

  it('round-trips an MFA error, keeping colons in the message', async () => {
    const { encodeMfaError, decodeMfaError } = await import('./deviceSession');
    expect(decodeMfaError(encodeMfaError('CODE', "That code didn't work: try again"))).toEqual({
      kind: 'CODE', message: "That code didn't work: try again",
    });
    expect(decodeMfaError(encodeMfaError('EXPIRED', 'Your sign-in timed out.'))).toEqual({
      kind: 'EXPIRED', message: 'Your sign-in timed out.',
    });
    expect(decodeMfaError('SIGNIN_NOTICE:x')).toBeNull();
    expect(decodeMfaError(undefined)).toBeNull();
  });
});
