# LearnIQ LMS: Fixes Before Staging

This is the list of things to fix or decide before LearnIQ goes to a staging
environment with real data. It combines the gaps found while writing the test
suite (`qa_coverage_gaps.md`) with a deployment and security review of the
repository.

Items are ordered by urgency:

- **P0: Blockers.** Security or data-leak risk. Fix before any real data or
  real users touch staging.
- **P1: Business correctness.** Wrong numbers, broken flows or confusing
  behaviour that HR and employees will notice.
- **P2: Hardening and decisions.** Improvements and product decisions to close
  before production.

Each item lists the evidence, the fix, and the test cases that prove it's fixed.

> **About "100% security":** no one can guarantee it, and this review can't
> either. It's based on reading the code, not on running attacks. After the P0
> and P1 fixes, run the full manual suite, add dependency scanning
> (`npm audit`, OWASP Dependency-Check) and get an independent penetration test
> before production.

---

## P0: Blockers (security and data leak)

### P0-1. Real secrets have fallback values committed in `docker-compose.yml`

- **Evidence:** `docker-compose.yml` lines 48 (`JWT_SECRET`), 56 and 106
  (`INTERNAL_API_KEY`), 102 (`NEXTAUTH_SECRET`), 27 and 77 (MinIO password)
  use `${VAR:-<default>}` with a non-empty default. Lines 10 and 46 hard-code
  the database password. The backend's `application.yml` also has a
  development JWT secret as its default.
- **Risk:** If any variable is missing on staging, the app starts with a
  secret that anyone with repo access knows:
  - With the known JWT secret, anyone can forge a token for any user,
    **including Admin**, and read or change every company's data.
  - With the known `NEXTAUTH_SECRET`, anyone can forge session cookies.
  - With the known `INTERNAL_API_KEY`, anyone can call `/auth/oauth-callback`
    and get tokens for any email address.
- **Fix:**
  1. Change these to required variables, e.g. `${JWT_SECRET:?JWT_SECRET must be set}`,
     so the stack refuses to start without them.
  2. Make the backend refuse to start if the JWT secret is shorter than 32 bytes
     or equals the development placeholder.
  3. Generate new random secrets for staging (e.g. `openssl rand -base64 48`)
     and store them outside git.
  4. Treat every value that has ever been in the repo as public. Never reuse one.
- **Verify:** SEC-013. Also start the backend without `JWT_SECRET` and confirm it
  refuses to start.

### P0-2. Demo data with a known Admin password is seeded automatically

- **Evidence:** `docker-compose.yml:51` hard-codes `SEED_ENABLED: "true"`.
  `DataSeeder` creates `admin@company.com` (ADMIN), three HR users and ten
  employees, all with the password `password`.
- **Risk:** Anyone who has read the README can sign in to staging as a
  platform Admin.
- **Fix:** Set `SEED_ENABLED=false` for staging (make it an environment
  variable, not a literal). If demo data is needed, change every seeded
  password straight after the first start, and deactivate or delete
  `admin@company.com` once a real admin exists.
- **Verify:** On staging, sign-in as `admin@company.com` / `password` must fail.

### P0-3. Database, object storage and backend ports are published to the host

- **Evidence:** `docker-compose.yml` publishes `5544` (Postgres), `9000` and
  `9001` (MinIO API and console, default credentials `minioadmin`) and `8081`
  (backend).
- **Risk:** On a server with a public IP, the database and video storage can
  be reached directly, bypassing every check in the app.
- **Fix:**
  - Expose only the reverse proxy (HTTPS 443) that serves the frontend.
  - Remove the `ports:` entries for `db`, `minio` and `backend` in a staging
    compose override. Services still reach each other on the Docker network.
  - Set strong MinIO and Postgres credentials.
  - Pin `quay.io/minio/minio:latest` to a specific version.
- **Verify:** From another machine, ports 5544, 9000, 9001 and 8081 must not
  answer.

### P0-4. HTTPS, secure cookies and correct URLs

- **Evidence:** `middleware.ts:36` sets the cookie `Secure` flag only when
  `NEXTAUTH_URL` starts with `https://`. The compose file hard-codes
  `NEXTAUTH_URL`, `CORS_ORIGINS` and `FRONTEND_URL` to `http://localhost:3000`.
- **Risk:** Over plain HTTP the session cookie travels unencrypted. Links in
  emails would point to localhost.
- **Fix:** Put staging behind HTTPS. Set `NEXTAUTH_URL`, `FRONTEND_URL` and
  `CORS_ORIGINS` to the staging `https://` domain.
- **Verify:** SEC-009. The session cookie shows HttpOnly and Secure. Invite
  links use the staging domain.

### P0-5. Email defaults to "live" mode

- **Evidence:** `docker-compose.yml:60` sets `MAIL_MODE: ${MAIL_MODE:-live}`.
- **Risk:** If staging holds real employee data and SMTP is configured, invites,
  reminders, overdue notices and broadcasts go to real people.
- **Fix:** On staging set `MAIL_MODE=sandbox` and put only QA inboxes in
  `MAIL_SANDBOX_ALLOW`. Keep `DEADLINE_EMAILS_ENABLED=false` until it's tested.
- **Verify:** EMAIL-002, EMAIL-004.

### P0-6. Rate limits can be bypassed with a fake `X-Forwarded-For` header

- **Evidence:**
  - `app/api/backend/[...path]/route.ts:30–31` copies the browser's
    `X-Forwarded-For` to the backend unchanged.
  - `middleware.ts:101` and `lib/auth.ts:33` do the same for sign-in.
  - `AuthController.java:70–77` trusts the first value of that header as the
    client IP.
- **Risk:** An attacker can send a different fake IP with every request. That
  defeats:
  - the per-network sign-in limit (50 failures per client)
  - the sign-up limit (20 per 10 minutes), which allows unlimited spam access
    requests

  The per-account limit (5 failures) still works.
- **Fix:**
  - Have the reverse proxy overwrite `X-Forwarded-For` with the real client IP.
  - In Next.js, don't forward the browser's header. Send the IP from
    `req.ip` or the proxy's trusted header as a separate internal header.
  - Have the backend accept that header only from the frontend container,
    together with the `X-Internal-Key` check.
- **Verify:** REG-007 and AUTH-014, with a random `X-Forwarded-For` added to
  every request. The limits must still apply.

### P0-7. Remove the development OAuth fallback

- **Evidence:** `lib/auth.ts:190` allows an OAuth sign-in when the backend is
  unreachable and `NODE_ENV === 'development'`. The README itself says to remove
  it for production.
- **Risk:** Low while `NODE_ENV=production` (the compose file sets it), but one
  wrong environment variable would let anyone in.
- **Fix:** Delete the fallback.

### P0-8. Add HTTP security headers

- **Evidence:** `next.config.mjs` defines no `headers()`.
- **Risk:** The app can be framed by another site (clickjacking), and there is
  no Content-Security-Policy to limit the damage of any injected script.
- **Fix:** Add `Strict-Transport-Security`, a `Content-Security-Policy`
  (including `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff` and
  `Referrer-Policy: strict-origin-when-cross-origin`.
- **Verify:** Check the response headers in DevTools, and that the site
  refuses to load in an `<iframe>`.

### P0-9. CSV exports can carry spreadsheet formulas

- **Evidence:** `HREmployeesClient.tsx:41`, `UserManagementClient.tsx:52` and
  `AnalyticsClient.tsx:111` only quote values.
- **Risk:** A name typed as `=HYPERLINK(...)` (by a self-registering user, for
  example) runs as a formula when HR opens the export in Excel.
- **Fix:** In all three exporters, prefix values that start with `=`, `+`, `-`,
  `@`, tab or carriage return with a `'`.
- **Verify:** SEC-016.

---

## P1: Business correctness

### P1-1. Employee pages and HR pages use different "lesson complete" rules (GAP-DATA-01)

- **Evidence:** `data/courses.ts:440` needs the video watched **and** the quiz
  passed. `ProgressCalculationService.java:162`, which drives the HR roster,
  dashboard, analytics, overdue alerts and deadline emails, counts the video
  only.
- **Impact:** An employee who is stuck on a failed quiz looks on track to HR.
  No overdue alert or email is sent for that lesson.
- **Fix:** Make `ProgressCalculationService` use the same rule as the gate in
  `ProgressService.isLessonDone`: video complete **and** quiz passed (if the
  lesson has a quiz). The prefetch must then also load passed quiz attempts.
- **Verify:** PROG-007, PROG-008, SCHED-014, E2E-005.

### P1-2. Different pages count different employees (GAP-DATA-03)

- **Evidence:**
  - HR roster total: excludes pending access requests.
  - Analytics, HR dashboard and in-app alerts: count every employee,
    including invited, inactive and pending requests.
  - Deadline emails: active employees only.
- **Impact:** Headcounts don't match between pages. Deactivated or rejected
  people show up as "at risk".
- **Fix:** Agree one rule (recommended: headcount = everyone except pending
  requests; risk, alerts and emails = active only). Apply it in
  `AnalyticsService.scopedEmployees` and `AlertNotificationService`.
- **Verify:** DASH-002, DASH-003, DATA-001, DATA-003.

### P1-3. The employee landing page crashes when no course is visible (GAP-FLOW-01)

- **Evidence:** `app/dashboard/employee/page.tsx:8` reads `.slug` from
  `getDefaultCourse(...)`, which is `undefined` when the list is empty.
- **Fix:** When there are no courses, redirect to `/dashboard/employee/courses`
  and show an empty state ("No courses assigned yet").
- **Verify:** DASH-013.

### P1-4. A failed quiz submission hangs with no message (GAP-FLOW-02)

- **Evidence:** `QuizPanel.tsx:66–80` has no `try/catch`.
- **Fix:** Catch the error, show the server's message, reset `submitting`,
  and keep the learner's answers.
- **Verify:** QUIZ-013, QUIZ-014.

### P1-5. Pages that load data need error states (GAP-FLOW-03)

- **Evidence:** `HRNotificationsClient.tsx:65` uses `Promise.all(...)` with no
  `.catch`.
- **Fix:** Add a `.catch` with an error message and a Retry button. Check every
  page that loads data on the client in the same way.
- **Verify:** ERR-002.

### P1-6. All sign-in failures say "Invalid email or password" (GAP-AUTH-02)

- **Evidence:** `lib/auth.ts:117` and `LoginForm.tsx:66`.
- **Fix:** Pass the backend's reason through for these cases:
  - "Account is not active"
  - "Your company's access has been deactivated…" (the backend only reveals
    this after a correct password, so it's safe to show)
  - "The server is unavailable, try again", when the backend can't be reached

  Keep the generic message for a wrong email or password.
- **Verify:** AUTH-012, TENANT-022, ERR-001.

### P1-7. The deadline day is shown as "0d overdue" (GAP-REQ-02)

- **Evidence:** `DripCalculator.java:45` treats the deadline day as overdue, so
  `EmployeeCoursesClient.tsx:82` "Due today" can never appear.
- **Fix:** Decide the rule. If the deadline day should still count as due, use
  `today.isAfter(deadline)` for OVERDUE in `DripCalculator`, and update
  `DripCalculatorTests` and the deadline-email timing.
- **Verify:** SCHED-006.

### P1-8. The platform tenant appears on the public sign-up form (GAP-REG-01)

- **Evidence:** `CompanyService.listActiveOptions()` includes
  "LearnIQ Platform".
- **Fix:** Exclude the platform tenant, or add a "visible on sign-up" flag per
  company.
- **Verify:** REG-001.

### P1-9. Anonymous sign-ups can create departments (GAP-REG-02)

- **Evidence:** `AuthService.java:127` saves any typed department.
- **Fix:** On sign-up, accept only an existing department (a dropdown, or
  leave it blank). Let HR assign the department when approving.
- **Verify:** REG-014.

### P1-10. HR notification times are generated, not real (GAP-DATA-02)

- **Evidence:** `data/notifications.ts:103–141` builds `hoursAgo` from the list
  position and always adds a "Weekly learning digest is ready" alert.
- **Fix:** Use real completion times (they are already stored as
  `VideoProgress.completedAt`), and remove the hard-coded digest alert or tie it
  to a real digest.
- **Verify:** NOTIFY-006.

---

## P2: Hardening and decisions

| # | Item | Evidence | Recommended action |
|---|---|---|---|
| P2-1 | Password rules are only "at least 8 characters", with no maximum | `AuthDtos` (`@Size(min = 8)`) | Add a maximum of 72 bytes (BCrypt's limit). Recent Spring Security versions reject longer passwords with an exception that is likely to become a 500 error. Also block common passwords. Verify with a 100-character password in PWD-010 and ACCT-004. |
| P2-2 | Sign-in throttling is kept in memory | `LoginThrottle` (documented) | Fine for one instance. With several backend instances, or after a restart, the counters reset. Move them to Redis or the database before scaling out. |
| P2-3 | One-time links are written to backend logs outside live mode | `EmailService` (`logLink`) | Expected for testing. On staging, restrict who can read backend logs, because a logged invite or reset link lets the reader take over that account. |
| P2-4 | HR receives quiz answer keys | `QuizController.isPrivileged` | Decide. If HR doesn't need them, strip `correct` for HR as for employees. |
| P2-5 | The API lets HR broadcast to "admins" | `NotificationController` vs the HR UI | Restrict HR to `all`, `employees` and `hr` on the server too. |
| P2-6 | Video stream URLs work for any signed-in user | `VideoController.stream` checks only that the asset exists | Low risk (the IDs are unguessable), but a leaked URL works across companies. Consider short-lived signed stream URLs. |
| P2-7 | Notification read state is kept only in the browser | `data/notifications.ts:37–42` | Decide whether read state must sync across devices. If yes, store it on the server. |
| P2-8 | Backups | Not configured in the repo | Schedule Postgres (`pg_dump`) and MinIO bucket backups for staging, and test a restore once. |
| P2-9 | Missing features to decide on | GAP-AUTH-01, -03, -04; GAP-PERM-01; GAP-EMAIL-01 | Decide on Google/Microsoft sign-in buttons, the login password toggle, "remember me", redirecting signed-in users away from `/auth/login`, HR editing employee details, and Reply-To. Build them, or record them as out of scope. |
| P2-10 | Outdated documentation | GAP-DOC-01 | Fix the READMEs: seeded accounts, public endpoints, implemented features. |

---

## Suggested order of work

1. **Day 1, configuration only:** P0-1 to P0-5. No code changes except the
   JWT-secret startup check.
2. **Security code:** P0-6 to P0-9.
3. **Correctness:** P1-1 and P1-2 first (they affect every HR report), then
   P1-3 to P1-10.
4. **Retest:** run the smoke suite (the Critical cases), then the TENANT, SEC,
   RBAC, PROG, SCHED and DATA modules in full.
5. **Before production:** P2 items, dependency scanning, and an independent
   penetration test.
