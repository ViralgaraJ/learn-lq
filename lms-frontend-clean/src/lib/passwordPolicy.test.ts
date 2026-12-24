import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/services/http';
import { describePasswordError, passwordProblem } from './passwordPolicy';

const TOO_SHORT = 'Password must be at least 10 characters.';
const TOO_LONG = 'Password must be at most 64 characters.';
const HAS_EMAIL = 'Password must not contain your email address.';

describe('passwordProblem', () => {
  it('rejects fewer than 10 characters', () => {
    expect(passwordProblem('abcdefghi')).toBe(TOO_SHORT);
  });
  it('accepts exactly 10', () => {
    expect(passwordProblem('orbitlamp7')).toBeNull();
  });
  it('rejects more than 64 characters', () => {
    expect(passwordProblem('orbit-lantern-'.repeat(5))).toBe(TOO_LONG);
  });
  it('rejects more than 72 UTF-8 bytes even under 64 characters', () => {
    expect(passwordProblem('ශ්‍රී'.repeat(6))).toBe('Password is too long. Try a shorter one.');
  });
  it("rejects a password containing the email's name, ignoring case", () => {
    expect(passwordProblem('Kasun.Perera2026!', 'kasun.perera@acme.lk')).toBe(HAS_EMAIL);
  });
  it('ignores email names shorter than 4 characters', () => {
    expect(passwordProblem('li-orbit-lamp-9', 'li@acme.lk')).toBeNull();
  });
  it('skips the email rule without an email', () => {
    expect(passwordProblem('orbit-lantern-42', null)).toBeNull();
  });
});

describe('describePasswordError', () => {
  it("shows the server's message for WEAK_PASSWORD", () => {
    const err = new ApiError(400, 'This password is too common. Choose something harder to guess.', 'WEAK_PASSWORD');
    expect(describePasswordError(err, 'link expired')).toBe(
      'This password is too common. Choose something harder to guess.',
    );
  });
  it('falls back for other API errors', () => {
    expect(describePasswordError(new ApiError(400, 'Invalid or expired token', 'BAD_REQUEST'), 'link expired')).toBe(
      'link expired',
    );
  });
  it('falls back for non-API errors', () => {
    expect(describePasswordError(new Error('boom'), 'link expired')).toBe('link expired');
  });
});
