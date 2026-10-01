# LearnIQ LMS: QA Coverage Gaps and Open Questions

These gaps were found while designing the manual test suite
(`full_e2e_manual_test_cases.csv`) by reading the frontend and backend source
code. **None of them has been confirmed by running the application yet.**
Items marked *"Confirm in execution"* come from code review. Before logging
one as a defect, reproduce it with the related test case.

## Summary

| ID | Category | Title | Related test cases |
|---|---|---|---|
| GAP-AUTH-01 | Missing / unclear feature | Google/Microsoft sign-in is configured but has no buttons in the UI | – |
| GAP-AUTH-02 | Error handling | Every sign-in failure is shown as "Invalid email or password" | AUTH-012, ERR-001, TENANT-022 |
| GAP-AUTH-03 | ~~Missing feature~~ Resolved | Password show/hide toggle and "Keep me signed in" now on the login page | ACCT-005, AUTH-031 to AUTH-035 |
| GAP-AUTH-04 | Unclear requirement | A signed-in user can still open the login page | – |
| GAP-FLOW-01 | Broken workflow (confirm in execution) | Employee landing page may crash when no course is visible | DASH-013, ERR-007 |
| GAP-FLOW-02 | Broken workflow (confirm in execution) | A failed quiz submission leaves the button spinning with no message | QUIZ-013 |
| GAP-FLOW-03 | Error handling (confirm in execution) | HR Notifications has no error state if loading fails | ERR-002 |
| GAP-DATA-01 | Data inconsistency | Employee pages and HR/analytics use different "lesson complete" rules | PROG-008, SCHED-014, E2E-005 |
| GAP-DATA-02 | Data accuracy | HR notification times are generated, not real, and one alert is hard-coded | NOTIFY-006 |
| GAP-DATA-03 | Data inconsistency | Different pages count different sets of employees | DASH-002, DATA-001, DATA-003 |
| GAP-REQ-02 | Unclear requirement | Is a lesson "due today" or "overdue" on its deadline day? | SCHED-006 |
| GAP-REG-01 | Permission / unclear requirement | The platform tenant is offered on the public sign-up form | REG-001 |
| GAP-REG-02 | Permission inconsistency | Departments are created from sign-up and CSV import, but not from Add employee | REG-014, IMPORT-020, EMP-002 |
| GAP-PERM-01 | Missing feature / clarification | HR cannot edit an employee's name, email or department | – |
| GAP-PERM-02 | Clarification | HR receives quiz answer keys from the API | – |
| GAP-PERM-03 | Permission inconsistency | HR can send announcements to "admins" through the API | NOTIFY-010 |
| GAP-SEC-01 | Security (confirm in execution) | CSV exports don't neutralise spreadsheet formulas | SEC-016 |
| GAP-NOTIFY-01 | Design limitation | Read/unread state is stored only in the browser | NOTIFY-004, DATA-008 |
| GAP-EMAIL-01 | Missing feature | No Reply-To address on outgoing emails | – |
| GAP-TD-01 | Missing test data | Seed data drifts with time, and there is no large-data set or second admin | PERF-*, RBAC-032 |
| GAP-DOC-01 | Documentation | READMEs don't match the application | – |

---

## A. Missing or unclear functionality

### GAP-AUTH-01: Google/Microsoft sign-in is configured but has no buttons in the UI

- **Evidence:** `lms-frontend-clean/src/lib/auth.ts:138` and `:149` register
  the `GoogleProvider` and `AzureADProvider`. The frontend README describes
  "Continue with Google / Microsoft" as the sign-in flow. `LoginForm.tsx`
  renders only the email and password form, and nothing in `src/` calls
  `signIn('google')` or `signIn('azure-ad')`. The `/auth/not-registered` and
  `/auth/pending-approval` pages are reachable only through OAuth.
- **Also:** `lib/auth.ts:190` lets an OAuth sign-in through when the backend is
  unreachable and `NODE_ENV === 'development'`. The README says this fallback
  must be removed for production.
- **Impact:** OAuth can't be tested manually. The suite has no OAuth cases.
- **Question:** Is SSO in scope for this release? If yes, where should the
  buttons appear, and should the development fallback be removed?

### GAP-AUTH-03: Password show/hide toggle and "Keep me signed in" (resolved)

- **Status:** Resolved. Both features are now on the login page.
- **Password toggle:** the password field on `LoginForm.tsx` has an eye button
  to show or hide the password. Edge's own reveal button is hidden
  (`::-ms-reveal` in `globals.css`) so only one eye is shown.
- **"Keep me signed in":** a checkbox under the password field, unticked by
  default. It follows the usual enterprise behaviour:

  | Checkbox | How long the sign-in lasts |
  |---|---|
  | Ticked | Until the admin-set sign-in lifetime ends (default 30 days, set under Session policy). Survives closing the browser. |
  | Unticked | Until the browser is closed, and never longer than 12 hours. |

  How it works:
  - The backend shortens the device session to 12 hours when `rememberMe` is
    false (`AuthService.login`). The refresh token never outlives the session.
    Covered by `AuthServiceTest`.
  - At sign-in the browser gets a `lms_bs` cookie with no expiry, so the
    browser deletes it when it closes. The middleware sees a sign-in made
    without "Keep me signed in" that has no `lms_bs` cookie, and sends the user
    to `/auth/session-ended?reason=BROWSER_CLOSED`. That page signs out, which
    also ends the device session on the backend, and the sign-in page explains
    why.
- **Known limitation:** if Chrome or Edge is set to "Continue where you left
  off", the browser restores session cookies on start-up, so closing the
  browser does not sign the user out. Every website behaves this way. The
  12-hour limit still applies.
- **Tests:** ACCT-005 (Profile toggle), AUTH-031 to AUTH-035 ("Keep me signed in").

### GAP-AUTH-04: A signed-in user can still open the login page

- **Evidence:** The middleware matcher excludes `/auth/*`
  (`middleware.ts:216`), so a signed-in user who opens `/auth/login` sees the
  form instead of being sent to their dashboard.
- **Question:** Should signed-in users be redirected away from `/auth/login`?
  No test case asserts either behaviour until this is agreed.

### GAP-PERM-01: HR cannot edit an employee's name, email or department

- **Evidence:** The HR employee page (`app/dashboard/hr/employees/[id]/page.tsx`)
  offers only the schedule, devices, resend invite, deactivate/reactivate and
  delete. The only edit API is `PUT /users/{id}`, which is Admin-only
  (`UserController`, `@PreAuthorize("hasRole('ADMIN')")`).
- **Impact:** Changing an employee's department, a core HR task, needs an
  Admin. The "change employee department" cases in the suite run as Admin
  (USER-009, DEPT-006).
- **Question:** Is this intended?

### GAP-EMAIL-01: No Reply-To address on outgoing emails

- **Evidence:** No Reply-To handling exists anywhere in the backend. Emails go
  out with `MAIL_FROM` only.
- **Question:** Should replies go to the company's HR address? The suite has
  no Reply-To case.

---

## B. Broken or at-risk workflows (confirm in execution)

### GAP-FLOW-01: Employee landing page may crash when no course is visible

- **Evidence:** `app/dashboard/employee/page.tsx:8` redirects to
  `getDefaultCourse(new Date(), courses).slug`. When `courses` is empty,
  `getDefaultCourse` returns `courses[0]`, which is `undefined`
  (`data/courses.ts:265`), so reading `.slug` throws.
- **When it happens:** An employee whose company has no published course
  access, for example a newly created company, or after every course is
  revoked or unpublished.
- **Tests:** DASH-013, ERR-007.

### GAP-FLOW-02: A failed quiz submission leaves the button spinning with no message

- **Evidence:** `QuizPanel.tsx:66–80`. `submit()` awaits
  `progressApi.submitAttempt(...)` with no `try/catch`. If the call fails
  (network error, session ended, or the server's 400 "Watch the lesson video
  before taking its quiz."), `submitting` is never reset.
- **Impact:** The learner sees "Submit answers" loading forever, with no
  message.
- **Test:** QUIZ-013.

### GAP-FLOW-03: HR Notifications has no error state if loading fails

- **Evidence:** `HRNotificationsClient.tsx:65` loads the page with
  `Promise.all([...]).then(...)` and no `.catch`.
- **Impact:** If any of the three calls fails, the page may never show data or
  an error.
- **Test:** ERR-002.

### GAP-AUTH-02: Every sign-in failure is shown as "Invalid email or password"

- **Evidence:** `lib/auth.ts:117` returns `null` for any non-OK response
  except 409 (device limit) and 429 (throttled). The fetch `catch` also returns
  `null`. `LoginForm.tsx:66` then shows "Invalid email or password. Please try
  again." The backend returns specific reasons ("Account is not active",
  "Your company's access has been deactivated. Please contact your
  administrator."), but the user never sees them.
- **Impact:** Deactivated users, users of a deactivated company, and anyone
  signing in while the backend is down are told their password is wrong.
  That leads to needless password resets and support calls.
- **Question:** Should these cases show their own messages? Hiding them is a
  reasonable anti-enumeration choice, but the backend only reveals company
  deactivation after a correct password, so a clear message would be safe.
- **Tests:** AUTH-012, ERR-001, TENANT-022.

---

## C. Data inconsistencies

### GAP-DATA-01: Employee pages and HR/analytics use different "lesson complete" rules

- **Evidence:**
  - Employee side: `data/courses.ts:440` counts a lesson only when
    `videoDone && quizPassed`. `CoursePage.tsx` and the backend gate
    (`ProgressService.isLessonDone`) also require the quiz to be passed.
  - HR/analytics side: `ProgressCalculationService.java:162` counts
    `consecutiveCompleted(...)` over **completed videos only**. The quiz is
    ignored. The HR roster, HR dashboard, analytics, overdue alerts and
    deadline emails all use this service.
- **Impact:** For an employee who watched a lesson but failed its quiz:
  - The employee sees "Quiz required" and is blocked from the next lesson.
  - HR sees the lesson as complete and not overdue. No overdue alert or email
    is sent for it, even though the employee is stuck.
  - Progress percentages differ between My Progress and the HR pages.
- **Tests:** PROG-008 (direct check), SCHED-014, E2E-005.
- **Question:** Which rule is correct? The product documentation implies video
  and quiz.

### GAP-DATA-03: Different pages count different sets of employees

- **Evidence:**
  - HR roster total: excludes pending access requests
    (`HREmployeesClient.tsx:80`, `!e.awaitingApproval`), but includes Invited
    and Inactive accounts.
  - Analytics, and therefore the HR dashboard KPIs, plus in-app deadline
    alerts: every EMPLOYEE-role account regardless of status, including
    pending requests, Invited and Inactive (`AnalyticsService.java:446–450`,
    `AlertNotificationService` uses the same query).
  - Deadline email job: **ACTIVE employees only**
    (`DeadlineEmailService.java:111–112`).
- **Impact:** When there are pending requests, the HR dashboard "Employees"
  card and the roster "Total employees" disagree. Deactivated or rejected
  people can appear as "at risk" and in overdue notifications, but never in the
  emailed HR digest.
- **Tests:** DASH-002, DATA-001, DATA-003.
- **Question:** Which statuses should count in headcount, at-risk figures and
  alerts?

### GAP-DATA-02: HR notification times are generated, not real, and one alert is hard-coded

- **Evidence:** In `data/notifications.ts:103–141`, the HR "Completions" and
  "Milestones" items get `hoursAgo` values calculated from their position in
  the list (`8 + i * 6`, `12 + i * 7`), not from real event times. A
  "Weekly learning digest is ready" system alert is always added (`hoursAgo: 20`).
- **Impact:** The "x hours ago" labels on these items are not true. The digest
  alert appears whether or not a digest exists.
- **Test:** NOTIFY-006. Record the displayed times against real completion
  times.

---

## D. Permission and security clarifications

### GAP-REG-01: The platform tenant is offered on the public sign-up form

- **Evidence:** `CompanyService.listActiveOptions()` (`:63`) returns every
  active company. The seeder creates the admin's own tenant "LearnIQ Platform"
  as an active company (`DataSeeder.java:69`), so it appears in the sign-up
  company list.
- **Question:** Should outsiders be able to request access to the platform
  tenant? It should probably be hidden.

### GAP-REG-02: Departments are created from sign-up and CSV import, but not from Add employee

- **Evidence:**
  - Public sign-up creates any typed department in the chosen company
    (`AuthService.java:127`). The department stays even if the request is
    rejected.
  - CSV import also creates missing departments (`EmployeeService.java:225`).
  - HR "Add employee" refuses unknown departments with
    `"<name>" isn't a department of <company>... ask an admin to add it`
    (`EmployeeService.java:107`).
- **Impact:** Anonymous users can add departments to a company, and the rules
  differ by entry point.
- **Tests:** REG-014, IMPORT-020.

### GAP-PERM-02: HR receives quiz answer keys from the API

- **Evidence:** `QuizController.isPrivileged` (`:88`) treats HR like Admin, so
  `GET /quizzes` returns `correct` flags to HR.
- **Question:** Is this acceptable? HR cannot take quizzes as an employee, but
  an HR user could share the answers.

### GAP-PERM-03: HR can send announcements to "admins" through the API

- **Evidence:** The HR compose form only offers All users, Employees and HR
  (`HRNotificationsClient.tsx`, `HR_AUDIENCES`). `POST /notifications/broadcasts`
  accepts any audience for HR, including `admins`, scoped to the HR user's
  company.
- **Impact:** Low. Admins belong to the platform tenant, so such a broadcast
  reaches nobody. The UI and API rules still differ.

### GAP-SEC-01: CSV exports don't neutralise spreadsheet formulas

- **Evidence:** All three exporters (`HREmployeesClient.tsx:41`,
  `UserManagementClient.tsx:52`, `AnalyticsClient.tsx:111`) only wrap values in
  quotes. Values that start with `=`, `+`, `-` or `@` are not prefixed.
- **Impact:** An employee name such as `=HYPERLINK(...)` could run as a formula
  when HR opens the export in Excel.
- **Test:** SEC-016.

---

## E. Unclear requirements

### GAP-REQ-02: Is a lesson "due today" or "overdue" on its deadline day?

- **Evidence:** `DripCalculator.java:45` marks a lesson **Overdue when
  today ≥ deadline**, which includes the deadline day itself. "Due soon" alerts
  are only raised while a lesson is Active, which is at least 1 day before the
  deadline. So the "Due today" label in `EmployeeCoursesClient.tsx:82` can
  never appear. On the deadline day the employee sees "0d overdue · <lesson>"
  instead (`:78`).
- **Question:** Should the deadline day count as the last day to complete the
  lesson ("Due today") or as overdue? The answer changes SCHED-006 and the
  deadline-email timing.

### GAP-NOTIFY-01: Read/unread state is stored only in the browser

- **Evidence:** `data/notifications.ts:37–42`. Read state lives in
  `localStorage`, keyed by role and email.
- **Impact:** Read marks don't follow the user to another browser or device,
  and are lost when site data is cleared. This is a design limitation, not
  necessarily a defect.
- **Question:** Is per-device read state acceptable for this release?

---

## F. Missing test data or environment

### GAP-TD-01: Seed data drifts with time, and there is no large-data set or second admin

- **Seed data changes with time.** Program start dates are seeded relative to
  the day the database was created (`now - 45…49 days`), and course start
  dates relative to "now". Overdue and at-risk figures therefore grow every
  day. There is no fixed-date dataset, so expected numbers can't be written
  into test cases. Testers must record live values. The execution guide sets
  up dedicated QA accounts with controlled start dates.
- **No large dataset.** The 20,000–30,000 employee tests need a generated
  import. The execution guide section 3.5 includes a generator script.
- **No second admin.** No UI creates an Admin user (the Add user form only
  offers HR or Employee). RBAC-032 needs a second admin created directly by the
  environment owner, or it will be Blocked.
- **Sample videos need ffmpeg.** `VideoSampleSeeder` only creates the sample
  HLS clip when object storage and ffmpeg are available. Otherwise lessons show
  "No video for this lesson yet" until an admin uploads videos.

---

## G. Documentation

### GAP-DOC-01: READMEs don't match the application

| Document | Says | Actual (code) |
|---|---|---|
| `backend/lms/README.md` | Seeded HR `hr@company.com`, employees `*.*@company.com` | HR `hr@acme.com`, `hr@globex.com`, `hr@initech.com`; employees `@acme.com`, `@globex.com`, `@initech.com` |
| `backend/lms/README.md` | 12 users, 2 quizzes | 14 users (1 admin, 3 HR, 10 employees), 8 quizzes |
| `backend/lms/README.md` | `GET /courses` and `/presenters` are public | Every endpoint except sign-in, sign-up and emailed-link flows requires a token (`SecurityConfig`) |
| `backend/lms/README.md` | Video and notifications are not implemented | Both are implemented (`VideoController`, `NotificationController`, deadline emails) |
| `lms-frontend-clean/README.md` | OAuth-only sign-in; sprints 2–8 unchecked | Email/password sign-in; most sprint features exist |

The previous API test report (`qa-report/hr-qa-report.csv`, now deleted in the
working tree) recorded two defects:

- **DEF-001: 403 instead of 401 when not signed in.** This now appears fixed:
  `SecurityConfig` has a 401 entry point. It is re-checked by SEC-001.
- **DEF-002: admin email mismatch.** This came from a database seeded by an
  older build. Re-seed the test environment before execution.
