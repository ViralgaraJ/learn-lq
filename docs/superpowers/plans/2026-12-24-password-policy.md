# Password Policy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** New passwords must be 10–64 characters, not a common password, and not contain the user's email name. Enforced on the backend and mirrored in the three frontend forms.

**Architecture:** A Spring `@Component` `PasswordPolicy` with a bundled common-password list, called by `AuthService` at the three places a password is set. It throws a dedicated `WeakPasswordException` that maps to 400 `WEAK_PASSWORD`. The frontend has a small pure function with the same messages, and the forms show server `WEAK_PASSWORD` messages.

**Tech Stack:** Spring Boot 4.1 / Java 21 / JUnit 5 + Mockito + AssertJ; Next.js 15 / TypeScript / Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-password-policy-design.md`

## Global Constraints

- Messages (exact, shared by backend and frontend):
  - `Password must be at least 10 characters.`
  - `Password must be at most 64 characters.`
  - `This password is too common. Choose something harder to guess.`
  - `Password must not contain your email address.`
- Min 10, max 64 characters, max 72 UTF-8 bytes. Email rule only when the local part has 4+ characters. All comparisons are case-insensitive.
- Error code `WEAK_PASSWORD`, HTTP 400.
- No composition rules. Login is not checked, so existing passwords keep working.

## Review Focus

- Bad/expired invite or reset link together with a weak password: the user must see the link error, not the password error (Task 1 test `weakPasswordWithBadTokenStillReportsBadToken`).
- Weak new password in change-password with a wrong current password: "Current password is incorrect" wins (Task 1 test `changePasswordChecksCurrentBeforePolicy`).
- Multibyte password (e.g. Sinhala/emoji) of ≤64 chars but >72 bytes: rejected with the max message, never a 500 from bcrypt (Task 1 test `rejectsOver72Bytes`).
- Common password in different case/surrounding spaces, e.g. `Password123!` vs list `password123!`: case-insensitive match. Spaces are not trimmed, since a password is exactly what was typed (Task 1 test `commonCheckIgnoresCase`).
- Frontend: the server's `WEAK_PASSWORD` message is shown, not "invalid or expired link" (Task 2 test on `describePasswordError`).

---

### Task 1: Backend `PasswordPolicy` wired into AuthService

**Files:**
- Create: `backend/lms/src/main/java/com/viralgaraj/lms/service/PasswordPolicy.java`
- Create: `backend/lms/src/main/java/com/viralgaraj/lms/common/exception/WeakPasswordException.java` (extends `RuntimeException`, **not** `BadRequestException`)
- Create: `backend/lms/src/main/resources/security/common-passwords.txt` (generated: NCSC 100k list → `awk 'length>=10 && length<=64'` → lowercase → `sort -u`)
- Modify: `common/web/GlobalExceptionHandler.java`: add a handler for `WeakPasswordException` → `build(HttpStatus.BAD_REQUEST, msg, "WEAK_PASSWORD", "password", req)`
- Modify: `service/AuthService.java`: inject `PasswordPolicy`; call `passwordPolicy.check(pw, user.getEmail())` in `acceptInvite` and `confirmPasswordReset` right after `consumeToken`, and in `changePassword` right after the current-password check
- Modify: `dto/AuthDtos.java:78,86,92`: remove `@Size(min = 8, ...)`, keep `@NotBlank`
- Test: `backend/lms/src/test/java/com/viralgaraj/lms/service/PasswordPolicyTest.java` (new); `AuthServiceTest.java` (construct with a real `new PasswordPolicy()`, change `"newpw"` fixtures to a valid password e.g. `"orbit-lantern-42"`)

**Interfaces:**
- Produces: `public void PasswordPolicy.check(String password, String email)` throws `WeakPasswordException`; HTTP contract `400 {"code":"WEAK_PASSWORD","message":<one of the 4 messages>,"field":"password"}`.

- [ ] **Step 1: Write the list file and failing `PasswordPolicyTest`:** `rejectsShorterThan10` ("abcdefghi" → msg 1), `accepts10` ("orbitlamp7" OK), `rejectsOver64Chars` (65×"a"-ish non-common → msg 2), `rejectsOver72Bytes` (30× "ශ්‍රී"-style 3-byte chars, ≤64 chars, >72 bytes → msg 2), `rejectsCommon` ("1234567890" → msg 3), `commonCheckIgnoresCase` ("QWERTYUIOP" → msg 3), `rejectsEmailLocalPart` ("kasun.perera@acme.lk", "Kasun.Perera2026!" → msg 4), `shortLocalPartIgnored` ("li@acme.lk", "li-orbit-lamp-9" OK), `nullEmailSkipsEmailRule`.
- [ ] **Step 2: Run** `cd backend/lms && ./mvnw -q test -Dtest=PasswordPolicyTest`. Expected: compile FAIL (class missing).
- [ ] **Step 3: Implement `PasswordPolicy`** (loads the resource once in the constructor into a `Set<String>`) and `WeakPasswordException`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Failing AuthService tests:** `acceptInviteRejectsWeakPassword` (valid invite, "12345678" → `WeakPasswordException`, user still PENDING, hash unchanged), `confirmResetRejectsWeakPassword` (no `revokeAllForUser` call), `changePasswordRejectsWeakPassword`, `weakPasswordWithBadTokenStillReportsBadToken` (used token + "pw" → `BadRequestException`), `changePasswordChecksCurrentBeforePolicy` (wrong current + "pw" → `UnauthorizedException`). Run `./mvnw -q test -Dtest=AuthServiceTest`. Expected: the first three FAIL.
- [ ] **Step 6: Wire the policy into AuthService, the DTOs and the exception handler.** Add a `GlobalExceptionHandler` test only if one exists for other handlers; otherwise the handler is covered by the code review.
- [ ] **Step 7: Run** `cd backend/lms && ./mvnw -q verify`. Expected: BUILD SUCCESS, all tests pass.
- [ ] **Step 8: Commit** `feat(auth): password policy — 10–64 chars, no common passwords, no email name`.

### Task 2: Frontend mirror and error display

**Files:**
- Create: `lms-frontend-clean/src/lib/passwordPolicy.ts`
- Create: `lms-frontend-clean/src/lib/passwordPolicy.test.ts`
- Modify: `src/components/auth/AcceptInviteForm.tsx:31-32,57-61,80`; `src/components/auth/ResetPasswordForm.tsx:28-29,41-45,79`; `src/components/dashboard/employee/AccountSecurityCard.tsx:42-43,101` (and its catch block)

**Interfaces:**
- Consumes: the `WEAK_PASSWORD` contract from Task 1; `ApiError(status, message, code)` from `src/lib/services/http.ts`.
- Produces: `passwordProblem(password: string, email?: string | null): string | null` (rules 1, 2 and 4 with the exact messages; bytes via `new TextEncoder().encode(pw).length`); `describePasswordError(err: unknown, fallback: string): string` (returns `err.message` when `err` is an `ApiError` with code `WEAK_PASSWORD`, else `fallback`).

- [ ] **Step 1: Failing tests** in `passwordPolicy.test.ts` mirroring Task 1's cases for `passwordProblem` (except the common list), plus `describePasswordError`: WEAK_PASSWORD ApiError → its message; another ApiError → fallback; a plain Error → fallback.
- [ ] **Step 2: Run** `cd lms-frontend-clean && npx vitest run src/lib/passwordPolicy.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement both functions.** In the three forms, replace the `< 8` checks with `passwordProblem(password, email)`. The invite and reset forms have no email, so pass none; AccountSecurityCard passes its `email` prop. The catch blocks use `describePasswordError(err, <existing link message>)`, and the hint and placeholder text become `At least 10 characters`.
- [ ] **Step 4: Run** `npm test && npm run type-check`. Expected: all pass, 0 type errors.
- [ ] **Step 5: Commit** `feat(auth): password policy in the invite, reset and change-password forms`.
