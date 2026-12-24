# Password policy — short design

**Why:** Today the only rule is "8 characters or more", so `12345678` is accepted. This is a business
product holding HR data, so passwords must resist guessing. (Online guessing is already throttled by
`LoginThrottle`: 5 failures per account per 15 min.)

**Decided with the user (2026-12-24):**
- At least **10 characters**, at most **64**.
- Reject the most common passwords (~10,000) and passwords containing the user's email name.
- **No** composition rules (capital/symbol/digit). This follows current NIST SP 800-63B guidance.
- Existing passwords keep working. The rules apply only when a password is set: invite accept,
  password reset, change password.
- The frontend forms show the same rules.

**Approaches**
- **Service-level `PasswordPolicy` component (picked):** one backend class, called where a password is
  set. It can see the user's email, which a DTO annotation can't. Single source of the rules and messages.
- Bean Validation annotation on the DTOs: can't see the email (it comes from the token or user), so the
  email rule would live somewhere else.
- Breached-password API (HIBP k-anonymity): an extra network dependency on every password set. The bundled
  list covers the "common password" goal.

**Design**
- `PasswordPolicy.check(String password, String email)` throws `WeakPasswordException` (HTTP 400, code
  `WEAK_PASSWORD`) with one user-facing message. Checked in this order:
  1. length < 10: "Password must be at least 10 characters."
  2. length > 64: "Password must be at most 64 characters."; more than 72 UTF-8 bytes (bcrypt's limit;
     Sinhala/Tamil letters are 3 bytes): "Password is too long. Try a shorter one."
  3. in the common list (case-insensitive): "This password is too common. Choose something harder to guess."
  4. contains the email's local part (case-insensitive; only when the local part is 4+ characters):
     "Password must not contain your email address."
- Common list: the NCSC/HIBP 100k most-used passwords (SecLists), filtered to 10–64 characters, lowercased
  (≈9,300 entries). Bundled as `backend/lms/src/main/resources/security/common-passwords.txt` and loaded once.
- AuthService calls it in `acceptInvite`, `confirmPasswordReset` and `changePassword`. It runs **after**
  the token or current password is checked, so a bad link still says "bad link". The `@Transactional`
  rollback leaves the token unused when the password is rejected.
- DTOs drop their `@Size(min = 8)`, so the policy is the only source of the message.
- Frontend: `src/lib/passwordPolicy.ts` mirrors rules 1, 2 and 4 (the list stays server-side) with the same
  messages. The three forms (AcceptInviteForm, ResetPasswordForm, AccountSecurityCard) use it, the hint
  text changes to "At least 10 characters", and an `ApiError` with code `WEAK_PASSWORD` shows its message
  instead of "invalid or expired link".
