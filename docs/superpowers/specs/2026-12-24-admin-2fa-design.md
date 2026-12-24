# Admin two-factor sign-in (authenticator app) — design

## Intent

LearnIQ is sold as a business product. A platform **ADMIN** sees every company's HR and employee
data, so a stolen admin password must not be enough to get in. Admins prove a second factor with an
authenticator app (TOTP: Google Authenticator, Microsoft Authenticator, 1Password, …).

Today production has one admin account (the project owner's).

## Decided with the user (2026-12-24)

- **Authenticator app (TOTP)**, not email codes.
- **ADMIN only.** HR and EMPLOYEE sign-in does not change at all.
- **Required:** an admin without 2FA set up must set it up at their next sign-in before they can use the app.
- **Asked at every sign-in.** No "remember this device".
- **Two-step login** (approach A below).
- Lost phone: **10 one-time recovery codes** shown at setup, plus a documented server-side reset.

## Goals

1. An admin sign-in needs password **and** a valid 6-digit code (or an unused recovery code).
2. No access or refresh token, and no session, exists before the second factor passes.
3. First sign-in after release walks the admin through setup: QR code, confirm a code, save recovery codes.
4. Wrong codes count toward the existing per-account lockout (`LoginThrottle`: 5 failures / 15 min).
5. Everything security-relevant is in the audit log.

## Non-goals

- 2FA for HR or employees, or an opt-in toggle for them.
- SMS, email codes, passkeys/WebAuthn.
- "Remember this device".
- An admin UI to reset another admin's 2FA. With one admin there is nobody else to do it. The reset is a runbook command.

## Anti-goals (a failure even if it "works")

- Any path that gives an admin tokens with only a password. That includes SSO (Google/Microsoft), refresh,
  invite accept and password reset.
- An admin locked out with no way back in (the recovery codes and the server reset both exist).
- HR or employee sign-in getting slower, different, or broken.
- The TOTP secret stored readable in the database or its backups.

## Constraints

- Backend Spring Boot 4.1 / Java 21, Flyway (next migration **V29**), Postgres 16.
- Frontend Next.js 15 + NextAuth 4 Credentials provider. All backend calls go through the BFF proxy, and the
  sign-in call goes from NextAuth `authorize()` straight to the backend.
- Existing sign-in features must keep working for admins: device/session limit (`409 SESSION_LIMIT_REACHED`
  with evict-and-retry), "Keep me signed in" (`rememberMe`), `deviceId`, throttle messages (`429`),
  `ACCOUNT_UNAVAILABLE` (`401`).
- CSP allows `img-src data:`, so a QR code can be a data-URL image.
- Secrets come from SSM Parameter Store into env vars (`deploy.sh` writes `/opt/learniq/.env`).

## Approaches

- **A. Two-step login (picked).** `/auth/login` with a correct password for an admin returns a short-lived
  single-use challenge instead of tokens. A second call with the challenge and the code creates the session
  and tokens. Tokens never exist before 2FA, so no other endpoint changes.
- B. Issue tokens with an "MFA pending" flag that every endpoint must check. Rejected: a password-only
  holder already has a token, and one missed check is a bypass.
- C. Password and code on one form. Rejected: it shows who has 2FA, and setup doesn't fit.

## Design

### Data (V29)

- `users`: `mfa_secret_enc text null` (AES-256-GCM ciphertext, base64 `iv||ct||tag`), `mfa_enabled_at
  timestamptz null`, `mfa_last_step bigint null` (last accepted TOTP time-step, stops code replay).
- `mfa_recovery_codes(id uuid pk, user_id fk users on delete cascade, code_hash text, used_at timestamptz null)`.
  The codes are stored hashed (SHA-256 of the normalised code; they're 10 random chars so no slow hash is needed).
- `mfa_challenges(id uuid pk, user_id fk, token_hash text unique, purpose text — VERIFY | ENROLL,
  pending_secret_enc text null (ENROLL only), failed_attempts int default 0, expires_at, verified_at null,
  used_at null, created_at)`. Creating a challenge marks the user's older open challenges used *(builder's call)*,
  so only the newest one works and two ENROLL secrets can't race.
- `user_sessions`: `mfa_verified boolean not null default false`, set true only for sessions opened by
  `/auth/login/mfa`.

### TOTP

- RFC 6238: HMAC-SHA1, 6 digits, 30 s step, accept steps −1, 0, +1. Reject a step ≤ `mfa_last_step`.
  Hand-rolled with `javax.crypto.Mac` (about 40 lines) and tested against the RFC 6238 test vectors. No new
  dependency.
- Secret: 20 random bytes, Base32 for the app. otpauth URI:
  `otpauth://totp/LearnIQ:{email}?secret={B32}&issuer=LearnIQ&algorithm=SHA1&digits=6&period=30`.
- Encryption key: env `MFA_ENCRYPTION_KEY` (base64, 32 bytes), from SSM `/learniq/{env}/MFA_ENCRYPTION_KEY`.
  **No key, nobody enrolled yet = MFA off:** admins sign in with a password as today, and the backend logs a WARN
  at startup and on each admin sign-in. Without this the site would break before the parameter exists.
  **No key, but some user has `mfa_enabled_at` = fail closed** *(builder's call)*: admin sign-in is refused with
  503 "Two-factor sign-in is misconfigured. Contact support." and an ERROR log. HR and employees are unaffected.
  So a lost or dropped key can never silently downgrade admins to password-only. If the key is replaced, existing
  secrets fail to decrypt: treat that as "not enrolled". The admin is then refused (fail closed), and the runbook
  reset re-enrolls them.

### Backend flow

`POST /auth/login` (unchanged request). After the password, status and company checks, if the user is ADMIN
**and** MFA is on (key present):
- Has 2FA: create a VERIFY challenge (5 min) and return **200** `{ "mfa": "VERIFY", "mfaToken": "<raw>" }`.
  No session, no tokens, and `lastLoginAt` is not touched.
- No 2FA yet: generate a secret, create an ENROLL challenge (10 min) holding the encrypted pending secret, and
  return **200** `{ "mfa": "ENROLL", "mfaToken", "otpauthUri", "secret": "<B32 for manual entry>" }`.

The response type `AuthResultResponse` gets optional `mfa`, `mfaToken`, `otpauthUri`, `secret` fields
(null otherwise, and `jackson non_null` hides them). HR and employee responses are byte-for-byte unchanged.

`POST /auth/login/mfa`, a new public endpoint, rate-limited like login:
`{ mfaToken, code?, recoveryCode?, deviceId?, evictSessionIds?, rememberMe?, confirmDeviceSignOut? }`
1. Find the challenge by hash. If it is missing, expired, used, has `failed_attempts >= 5`, or the user is no
   longer an active admin: `400 MFA_CHALLENGE_INVALID` "Your sign-in timed out. Please sign in again."
2. `LoginThrottle.check(email, client)`, the same counters as password failures.
3. If not `verified_at`: check `code` against the stored secret (VERIFY) or the pending secret (ENROLL), or for
   VERIFY only, an unused recovery code. Wrong (code **or** recovery code): `failed_attempts += 1` (saved even
   though the request fails, so the transaction uses `noRollbackFor` for this exception too),
   `throttle.recordFailure`, audit `MFA_CODE_FAILED`, then `401 MFA_CODE_INVALID`
   "That code didn't work. Check the time on your phone and try again." Right: set `verified_at` and
   `mfa_last_step` (or mark the recovery code used).
4. ENROLL, on the first verify: move the pending secret into `users.mfa_secret_enc`, set `mfa_enabled_at`, and
   generate 10 recovery codes (format `xxxxx-xxxxx`, lowercase base32 without ambiguous chars). Audit
   `MFA_ENABLED`.
5. `sessionService.start(...)` exactly as `login()` does (rememberMe, the 12 h cap, confirmDeviceSignOut). On
   `SessionLimitException` the challenge stays verified and unused, so the evict-and-retry call sends the same
   `mfaToken` **without a code**. The transaction must not roll back `verified_at`, so it uses
   `noRollbackFor = SessionLimitException`, as `login()` does.
6. Mark the challenge used, set `lastLoginAt`, `throttle.recordSuccess`, and return the normal
   `AuthResultResponse` (tokens). ENROLL also returns `recoveryCodes: [...]` once. If a recovery code was used,
   audit `MFA_RECOVERY_CODE_USED` and include `recoveryCodesLeft`.

### Throttle (builder's call)

`AuthController.login` today calls `loginThrottle.recordSuccess(email)` whenever the password step returns. For an
MFA response (`mfa != null`) it must **not**. Otherwise someone with the password could reset the counter
between code guesses. `recordSuccess` happens only in `/auth/login/mfa` after a correct code. Combined with the
5-wrong-codes-per-challenge cap and the shared 5-per-15-min account counter, guessing a 6-digit code is not
practical.

### Closing the side doors

- **SSO** (`oauthCallback`): refuse ADMIN users with 403 "Admins sign in with email, password and authenticator
  code." SSO is off today (`SSO_ENABLED = false`); this keeps it safe if it's turned on.
- **Refresh** *(builder's call)*: sessions that existed before release were opened with a password only. While
  MFA is on, `refresh()` refuses an ADMIN whose session has `mfa_verified = false`, and the legacy path for
  refresh tokens with no session (`AuthService.refresh`, the no-session branch) is refused for ADMIN. Both
  return the normal 401 that sends the browser to sign-in, so on release day the owner signs in again once with
  2FA. HR and employee refresh is unchanged.
- **Invite accept and password reset:** they don't sign in (the frontend calls `signIn` afterwards, which goes
  through `/auth/login`, and so through 2FA). Check that they issue no tokens for admins.
- **Role changes:** nothing in the app changes a user to or from ADMIN (users are created as EMPLOYEE, and admins
  come from the seeder or the database). Nothing to do. A future "make admin" feature would enroll at the next
  sign-in, because no secret exists.

### Admin's own controls (Profile, ADMIN only)

- "Two-factor authentication: on since {date}" and "Recovery codes left: N".
- **Regenerate recovery codes** (needs current password plus a code): replaces all 10. Audit
  `MFA_RECOVERY_CODES_REGENERATED`.
- No "turn off 2FA" button (it's required).

### Server-side reset (runbook)

`deploy/ec2/README.md` gets a section: a Session Manager shell, then a `docker compose exec db psql` one-liner
that clears `mfa_secret_enc`, `mfa_enabled_at`, `mfa_last_step` and deletes the recovery codes for one email.
The admin then enrolls again at their next sign-in. Plus how to create `MFA_ENCRYPTION_KEY`
(`openssl rand -base64 32` + `aws ssm put-parameter --type SecureString`). Losing that key means every admin
re-enrolls (the reset for all).

### Frontend

- `authorize()`: if the backend returns `mfa`, throw `encodeMfaChallenge({ mode, mfaToken, otpauthUri?, secret? })`
  (same pattern as `encodeSessionLimit`). A second Credentials sign-in with `mfaToken` + `code`/`recoveryCode`
  posts to `/auth/login/mfa`, and maps 400/401/409/429 the same way as today.
- `LoginForm`: a new step after the password.
  - **VERIFY:** "Enter the 6-digit code from your authenticator app" (numeric input, autocomplete
    `one-time-code`, autofocus) with a "Use a recovery code instead" link.
  - **ENROLL:** "Set up two-factor sign-in": the QR code (data-URL from the `qrcode` npm package, MIT), a
    "Can't scan? Enter this key" box with the secret, and a code input. After success it shows the 10 recovery
    codes with Copy / Download .txt and "I've saved these" before continuing to the dashboard.
  - The session-limit step keeps working after the code step (the retry reuses the `mfaToken`).
  - "Back" returns to the email/password step.
- Admin Profile: the 2FA status card above.

### Audit actions (new)

`MFA_ENABLED`, `MFA_RECOVERY_CODE_USED`, `MFA_RECOVERY_CODES_REGENERATED`, `MFA_CODE_FAILED` (category
security/account, alongside `PASSWORD_CHANGED`).

## Left to the builder

- Package and class names (follow `service/`, `controller/`, `dto/` as they are).
- How the challenge cleanup runs (piggyback on an existing scheduled cleanup if there is one).
- Exact copy on the setup screen beyond the messages above.
- Test split, as long as the RFC 6238 vectors, replay rejection, the session-limit retry and the "no tokens
  before 2FA" rule are each pinned by a test.
