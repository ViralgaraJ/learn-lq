# LearnIQ LMS: Manual QA Execution Guide

This guide explains how to set up, run and record the manual test suite in
`full_e2e_manual_test_cases.csv` (453 test cases across 30 modules). The
coverage breakdown is in `qa_test_coverage_summary.csv`, and the gaps found
while designing the suite are in `qa_coverage_gaps.md`.

---

## 1. Scope

The suite covers the application as it exists in this repository:

| Area | Where it lives |
|---|---|
| Frontend (Next.js 14, NextAuth) | `lms-frontend-clean/` on http://localhost:3000 |
| Backend API (Spring Boot 4, JWT) | `backend/lms/` on http://localhost:8081 (called through the frontend proxy `/api/backend/*`) |
| Database | PostgreSQL on localhost:5544 |
| Video storage | MinIO, console on http://localhost:9001 |

Roles under test: **Admin** (platform super-admin, all companies), **HR**
(own company only), **Employee** (own data only) and **Public** (not signed in).

Out of scope, because the features do not exist in the UI: Google/Microsoft
sign-in buttons, "remember me", a password show/hide toggle on the login page,
email Reply-To, and certificates. See the gap report.

---

## 2. Test environment

### 2.1 Start the stack

```bash
# from the repo root, with a .env file in place
docker compose up -d --build
docker compose ps          # db, minio, backend and frontend should be "running"
```

On first start the backend seeds demo data (`SEED_ENABLED=true`). **Seeding
only happens on an empty database.** To get back to a clean baseline on a
**test machine only**, run `docker compose down -v` followed by
`docker compose up -d`. This deletes all data.

### 2.2 Backend settings for testing

Set these in the root `.env` (or `docker-compose.yml`) of the **test
environment** before you start:

| Variable | Test value | Why |
|---|---|---|
| `MAIL_ENABLED` | `true` for the email module, `false` otherwise | Email tests need delivery on; everything else is safer with it off |
| `MAIL_MODE` | `sandbox` | **Never use `live` for testing.** In sandbox mode only allow-listed addresses receive mail |
| `MAIL_SANDBOX_ALLOW` | Your QA inbox(es) or `@your-qa-domain` | The only real recipients |
| `DEADLINE_EMAILS_ENABLED` | `false` | Turn the daily job on from the Admin UI only when you are testing it |
| `INTERNAL_API_KEY` | any long random value | Needed for test SEC-013 (SSO callback guard) |
| `APP_TIMEZONE` | `Asia/Colombo` (default) | Deadline-email job timezone |

Some test cases need a temporary override (restart the backend after each
change and put it back afterwards):

| Override | Used by |
|---|---|
| `JWT_ACCESS_TTL=60` or `120`, `JWT_REFRESH_TTL=300` | AUTH-019, AUTH-020 (token refresh and expiry) |
| `INVITE_TTL=120` | PWD-006 (expired invite) |
| `RESET_TTL=60` | PWD-011 (expired reset link) |
| `MAIL_MAX_PER_MINUTE=5` | EMAIL-018 (rate limit) |
| `MAIL_HOST=<unreachable host>` | EMAIL-017 (retry and failure) |

### 2.3 Browsers and devices

- Desktop: Chrome (primary), Edge and Firefox, latest versions.
- Mobile: Safari on iOS and Chrome on Android (real devices preferred;
  DevTools device mode is acceptable for layout checks).
- Several test cases need **two or more browsers at once** (device-limit and
  multi-company tests). Use different browsers or separate browser profiles.
  A private window counts as a separate device.

---

## 3. Test accounts

### 3.1 Seeded accounts (password `password` for all)

| Role | Company | Email | Name |
|---|---|---|---|
| Admin | LearnIQ Platform | `admin@company.com` | Admin Coordinator |
| HR | Acme Corp | `hr@acme.com` | Nadeesha Perera |
| HR | Globex | `hr@globex.com` | Tharindu Silva |
| HR | Initech | `hr@initech.com` | Amara Gunawardena |
| Employee | Acme Corp | `sarah.johnson@acme.com`, `ravindu.jayasinghe@acme.com`, `priya.karunarathna@acme.com`, `mike.perera@acme.com` | |
| Employee | Globex | `dilani.senanayake@globex.com`, `nimal.bandara@globex.com`, `lisa.fernando@globex.com` | |
| Employee | Initech | `james.silva@initech.com`, `saman.wickrama@initech.com`, `kasun.wijesinghe@initech.com` | |

Things to know about the seeded data:

- **Seeded accounts are never emailed** (their email is switched off). Use
  QA accounts for anything that needs to receive an email.
- **Seeded progress and schedules are relative to the day the database was
  seeded.** Program start dates were set to 45–49 days before seeding, so
  overdue counts grow over time. Record exact figures from the live system;
  don't copy them from an old run.
- The backend README lists `hr@company.com` and `sarah.johnson@company.com`;
  those addresses do not exist. Use the table above.
- **Don't lock seeded accounts.** Run the throttling tests (AUTH-014, AUTH-015)
  only against the dedicated QA accounts.

### 3.2 QA accounts to create

Create these before you start. The test cases refer to them by email. All use
`example.com`, which the system never sends mail to, so they are safe. Their
set-password links are written to the backend log (see 3.4).

Import this file into **Acme Corp** as HR `hr@acme.com` (Employees → Import CSV).
Replace `TODAY` with today's date in `YYYY-MM-DD` format:

```csv
fullName,email,department,joinedAt
QA Learner 01,qa.learner01@example.com,Engineering,TODAY
QA Learner 02,qa.learner02@example.com,Engineering,TODAY
QA Learner 03,qa.learner03@example.com,Engineering,TODAY
QA Learner 04,qa.learner04@example.com,Engineering,TODAY
QA Learner 05,qa.learner05@example.com,Engineering,TODAY
QA Learner 06,qa.learner06@example.com,Engineering,TODAY
QA Learner 07,qa.learner07@example.com,Engineering,TODAY
QA Learner 08,qa.learner08@example.com,Engineering,TODAY
QA Sched 01,qa.sched01@example.com,Finance,TODAY
QA Sched 02,qa.sched02@example.com,Finance,TODAY
QA Sched 03,qa.sched03@example.com,Finance,TODAY
QA Sched 04,qa.sched04@example.com,Finance,TODAY
QA Sched 05,qa.sched05@example.com,Finance,TODAY
QA Sched 06,qa.sched06@example.com,Finance,TODAY
QA Sched 07,qa.sched07@example.com,Finance,TODAY
QA Throttle 01,qa.throttle01@example.com,Operations,TODAY
QA Throttle 02,qa.throttle02@example.com,Operations,TODAY
QA Reset 01,qa.reset01@example.com,Operations,TODAY
QA PwChange 01,qa.pwchange01@example.com,Operations,TODAY
QA PwChange 02,qa.pwchange02@example.com,Operations,TODAY
QA Email 01,qa.email01@example.com,Operations,TODAY
QA Status 01,qa.status01@example.com,Operations,TODAY
QA Move 01,qa.move01@example.com,Operations,TODAY
QA Promote 01,qa.promote01@example.com,Operations,TODAY
QA Security 01,qa.security01@example.com,Operations,TODAY
```

Then activate every account by opening its invite link and setting the
password `QaPass#2026`. Leave `qa.pending01@example.com` and
`qa.pending02@example.com` **unactivated** (add them separately), because the
"Invited" state is what those tests need.

Other QA data that individual test cases create themselves (for example
`qa.newhire01`, `qa.delete01`–`04`, `qa.onboard01`–`02`) is named in each
test's Test Data column.

Additional setup, done by Admin:

| Item | Needed by |
|---|---|
| Company **QA Empty Co** with an HR `qa.hr.empty@example.com` (activated) and **no course access**, plus employee `qa.nocourse@example.com` | DASH-008, DASH-013, ANALYTICS-008 |
| Company **QA Scale Co** with HR `qa.hr.scale@example.com` and 25,000 employees (see 3.5) | PERF-001 … PERF-013 |
| An HR test user in Acme with an **allow-listed** real inbox | EMAIL-013, EMAIL-021 |
| One allow-listed Acme test employee | EMAIL-002, EMAIL-012, E2E-006 |
| Lesson videos uploaded (MP4) for at least lessons 1–4 of *Self Awareness & Foundation* | LESSON, QUIZ, E2E modules |

### 3.3 Finding IDs for API checks

Many authorization and isolation tests call the API from the browser console.
The frontend proxy `/api/backend/...` adds the signed-in user's token, so
**run each call in a tab signed in as the role the test names.**

Collect IDs once as Admin and keep them in your test-data sheet:

```js
// users (id, email, company, role)
fetch('/api/backend/users').then(r => r.json())
  .then(u => console.table(u.map(x => ({ id: x.id, email: x.email, company: x.companyName, role: x.role }))));
// companies
fetch('/api/backend/companies').then(r => r.json())
  .then(c => console.table(c.map(x => ({ id: x.id, name: x.name, active: x.active }))));
// quizzes of a course (ids of quiz, questions and options)
fetch('/api/backend/quizzes?courseSlug=self-awareness-foundation').then(r => r.json()).then(console.log);
```

In test steps, placeholders such as `<lisa id>` or `<globex id>` refer to these values.

### 3.4 Getting invite, reset and email-change links

With `MAIL_MODE=sandbox` (or mail off), links for addresses that are not
allow-listed are written to the backend log:

```bash
docker compose logs backend 2>&1 | grep "Link:" | tail -5
# [suppressed: Reserved address (can't receive mail)] invite email to qa.x@example.com. Link: http://localhost:3000/auth/accept-invite?token=...
```

Links are single-use. The Admin → Email Alerts → Email log shows every email
(sent, queued, suppressed, failed) with its reason.

### 3.5 Large dataset (25,000 employees)

Generate 5 files of 5,000 rows each and import them as the QA Scale Co HR
(or as Admin with QA Scale Co selected):

```python
import csv, datetime, random
random.seed(1)
depts = ["Engineering", "Finance", "Operations", "Sales", "Marketing",
         "Support", "Legal", "Research", "Logistics", "People Operations"]
today = datetime.date.today()
for part in range(5):
    with open(f"scale_{part+1}.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["fullName", "email", "department", "joinedAt"])
        for i in range(part * 5000, (part + 1) * 5000):
            joined = today - datetime.timedelta(days=random.randint(0, 120))
            w.writerow([f"Scale User {i:05d}", f"qa.scale{i:05d}@example.com",
                        random.choice(depts), joined.isoformat()])
```

Record real measurements only (DevTools Network "Finish" time, whether the
page stayed usable, timeouts and any wrong data). **Don't estimate numbers.**

### 3.6 Test files to prepare

| File | Content |
|---|---|
| `valid_3.csv`, `bad_rows.csv`, `dups.csv`, `aliases.csv`, `dates.csv`, `dayfirst.csv`, `monthfirst.csv`, `ambiguous.csv`, `conflict.csv`, `utf8_bom.csv`, `quoted.csv`, `depts.csv`, `blanks.csv`, `no_dept.csv`, `header_only.csv`, `empty.csv`, `mixed.csv` | As described in the Test Data column of the IMPORT-* cases |
| `roster.xlsx`, `photo.png` | Wrong-type import files (IMPORT-021) |
| `profile.jpg` (≈1.5 MB), `animation.gif`, `document.pdf`, `huge.jpg` (>10 MB) | Profile photo tests (ACCT-011, ACCT-012) |
| `lesson1.mp4` (H.264, ~2 min), a second MP4, `notes.pdf`, a corrupt file renamed `.mp4` | Video upload tests (COURSE-015 … COURSE-017) |

---

## 4. Recommended execution order

Run top to bottom; later modules depend on data and accounts from earlier ones.

| Phase | Modules (ID prefix) | Purpose |
|---|---|---|
| 0. Setup | – | Environment, accounts, IDs, files (section 3) |
| 1. Smoke | All **Critical** cases (72; see section 5) | Stop and report if the smoke run fails badly |
| 2. Access | AUTH, PWD, ACCT, REG, RBAC | Sign-in, sessions, roles |
| 3. Isolation & security | TENANT, SEC | Tenant boundaries and safe functional security checks |
| 4. Administration | USER, COMP, DEPT, SET | Admin configuration |
| 5. HR operations | DASH, EMP, IMPORT | Roster lifecycle, import/export |
| 6. Learning | COURSE, PRES, LESSON, QUIZ, QADMIN, SCHED, PROG | Content, drip schedule, tracking, assessment |
| 7. Reporting & comms | ANALYTICS, NOTIFY, EMAIL | Consistency of reports and messages |
| 8. Cross-cutting | NAV, RESP, ERR, DATA | Navigation, devices, failures, integrity |
| 9. Scale | PERF | Needs the 25,000-employee data set; run last |
| 10. End to end | E2E | Full business flows on a clean baseline |

**Destructive tests** (deactivating or deleting companies, deleting users,
revoking course access, changing platform settings or thresholds) must be
reverted as described in their Expected Result, or run last.

---

## 5. Critical flows (smoke suite)

| Module | Critical test IDs |
|---|---|
| Authentication / Password | AUTH-001, AUTH-002, AUTH-003, AUTH-022, AUTH-024, PWD-001, PWD-009 |
| Access requests | REG-002, REG-009 |
| Role & permission | RBAC-001, RBAC-002, RBAC-003, RBAC-018 |
| Tenant isolation | TENANT-001, -002, -003, -004, -005, -011, -014, -016, -017, -022 |
| Security | SEC-003, SEC-004, SEC-006, SEC-011, SEC-013 |
| Dashboards | DASH-001, DASH-009 |
| Employee management / import | EMP-001, EMP-022, EMP-029, IMPORT-002 |
| Admin | USER-001, USER-006, COMP-002 |
| Courses | COURSE-002, COURSE-006, COURSE-012, COURSE-015 |
| Lessons / quiz | LESSON-001, -003, -005, -008, QUIZ-001, -005, -006, QADMIN-002 |
| Schedule / progress | SCHED-001, SCHED-007, SCHED-014, PROG-001, PROG-007 |
| Reporting / notifications / email | ANALYTICS-001, NOTIFY-001, EMAIL-002, -004, -010, -011 |
| Cross-cutting | RESP-001, DATA-004, PERF-001, PERF-005, PERF-006 |
| End to end | E2E-001, -002, -004, -005, -006, -007, -010 |

---

## 6. Recording results

Fill in only the last four columns of the CSV. Don't edit the case
definition. If a case is wrong, raise it in **Comments**.

### Status

| Status | Use when |
|---|---|
| **Pass** | Every part of the Expected Result was observed |
| **Fail** | Any part of the Expected Result was not observed. Log a defect |
| **Blocked** | The case could not be run: a precondition could not be met, or an earlier defect prevents it. Name the reason and the blocking defect ID |
| **Not Executed** | Not run in this cycle (the default) |

### Actual Result

- Write what you **saw**, not what you expected: exact messages, the URL you
  landed on, counts and values, and timings for PERF cases.
- For a Pass, a short confirmation is enough, e.g. *"Redirected to
  /dashboard/hr; greeting 'Good morning, Nadeesha'; 4 employees."*
- For a Fail, give the difference, e.g. *"Expected 403; got 200 with Lisa's
  record."*
- Attach screenshots or recordings in the defect tracker, not in the CSV.

### Defect ID

- Log every Fail in the tracker, then put its ID in **Defect ID**
  (suggested format `LMS-DEF-###`).
- Several cases can share one defect. Use the same ID.
- For a Blocked case, put the **blocking** defect's ID here.
- A defect report needs: the test case ID, environment and build/commit,
  account used, steps, expected vs actual, evidence, and severity (Critical
  for security/tenant leakage or data loss; High for broken core flows).

### Comments

Use for observations that aren't failures: ambiguous behaviour, a data
precondition you had to adjust, or a pointer to a gap in `qa_coverage_gaps.md`.

---

## 7. Regression guidance

| Change type | Minimum regression set |
|---|---|
| Any release | Smoke suite (all Critical cases) |
| Auth, session or middleware changes | AUTH, PWD, ACCT, RBAC, SEC |
| Anything touching company/tenant scope, services or repositories | TENANT and SEC in full, plus DATA-007 |
| Drip schedule, progress or video logic | LESSON, QUIZ, SCHED, PROG, DATA-004, E2E-005, E2E-006 |
| Employee service or import | EMP, IMPORT, DASH-002/003, E2E-001, E2E-008 |
| Analytics or notifications | ANALYTICS, NOTIFY, DASH, DATA |
| Email or scheduler | EMAIL (in sandbox mode only), E2E-006 |
| Frontend layout or styling | NAV, RESP, plus the smoke suite on one mobile device |
| Performance-sensitive changes (roster, analytics, alerts queries) | PERF on the 25,000-employee data set |

Before a release sign-off: every Critical case has passed, every High case has
been run, and no open Critical or High defect remains without an agreed
workaround.

---

## 8. Safety rules

1. Test on a local or staging environment, **never on production**.
2. Keep `MAIL_MODE=sandbox` and allow-list only QA inboxes. Use `example.com`
   addresses for accounts that shouldn't receive mail.
3. Don't run load or brute-force tools. The throttling cases need at most a few
   manual attempts.
4. Put settings back after each test that changes them (self-registration,
   completion threshold, device policy, company active state, course access).
