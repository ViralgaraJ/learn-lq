# End-to-end tests

Real-browser and API tests for the employee site, run with [Playwright](https://playwright.dev).

## Running

The tests expect a **freshly seeded** stack (they use the demo accounts and change some of
their progress, so run them against a new database each time):

The easiest way is the throwaway stack in `docker-compose.e2e.yml` (repo root). It has its
own database and ports (frontend 3100, backend 8181), so it doesn't touch the dev stack on
3000/8081:

```bash
docker compose -f docker-compose.e2e.yml up -d --build    # fresh, seeded stack
cd lms-frontend-clean
npx playwright install chromium                           # once
E2E_BASE_URL=http://localhost:3100 E2E_API_URL=http://localhost:8181 \
  E2E_CHROMIUM="C:/Program Files/Google/Chrome/Application/chrome.exe" npm run test:e2e
cd .. && docker compose -f docker-compose.e2e.yml down -v  # throw it away
```

The video tests (EMP-15 to EMP-19, video review) need a browser that plays H.264 (the seeded sample clip). Playwright's own
Chromium can't, so point `E2E_CHROMIUM` at Google Chrome for those.

| Variable       | Meaning                                  | Default                 |
| -------------- | ---------------------------------------- | ----------------------- |
| `E2E_BASE_URL` | Frontend                                 | `http://localhost:3000` |
| `E2E_API_URL`  | Backend                                  | `http://localhost:8081` |
| `E2E_CHROMIUM` | A Chromium binary to use instead of Playwright's own | (Playwright's)  |

A failed test keeps a screenshot and a trace in `e2e-results/`; the HTML report is in
`e2e-report/` (`npx playwright show-report e2e-report`).

Employees may be signed in on one device at a time, so the tests run one after another.

## The QA spreadsheet, automated (`manual/`)

`manual/*.spec.ts` automate the cases in `qa-report/full_e2e_manual_test_cases.csv`. Each
test's title starts with the spreadsheet ID (`AUTH-014 …`). After a run, copy the results
into the spreadsheet:

```bash
npx playwright test e2e/manual          # writes e2e-results.json (don't pass --reporter)
node e2e/support/update-qa-csv.mjs      # sets Status / Actual Result / Comments per ID
```

Only rows with a matching test are touched; a failing test writes its error into Actual
Result, so read it before logging a defect. These tests use the e2e stack's containers
directly (`support/stack.ts`): invite and reset links are read from the backend log
(`MAIL_MODE=sandbox`) and some set-up is done in the database, so run them only against
`docker-compose.e2e.yml`.

Token-expiry cases (AUTH-019, AUTH-020, AUTH-033) need a backend with short token lifetimes
and are skipped otherwise:

```bash
E2E_JWT_ACCESS_TTL=60 E2E_JWT_REFRESH_TTL=300 docker compose -f docker-compose.e2e.yml up -d --wait backend
E2E_SHORT_TOKENS=1 npx playwright test e2e/manual -g "AUTH-0(19|20|33)"
node e2e/support/update-qa-csv.mjs
docker compose -f docker-compose.e2e.yml up -d --wait backend   # back to normal lifetimes
```

| File | Cases |
| ---- | ----- |
| `manual/auth.spec.ts` | AUTH-001 … AUTH-035 |
| `manual/account.spec.ts` | PWD-001 … PWD-012, ACCT-001 … ACCT-014 |
| `manual/access.spec.ts` | RBAC-001 … RBAC-034, TENANT-001 … TENANT-023, SEC-001 … SEC-017 |

## Test cases

### Sign-in and navigation (`employee/auth-navigation.spec.ts`)

| ID     | Case |
| ------ | ---- |
| EMP-01 | A wrong password is refused with a clear message |
| EMP-02 | An employee lands on their current course after signing in |
| EMP-03 | The menu reaches My Courses, My Progress and Notifications |
| EMP-04 | HR and admin pages send an employee back to their own area |
| EMP-05 | An unknown course shows the 404 page, whose button returns to the dashboard |
| EMP-06 | Signing in on a second device signs the first out, and says why |
| EMP-07 | Signing out ends the session |
| EMP-08 | After too many wrong passwords the sign-in form says the account is paused |

### Courses and quizzes (`employee/course-quiz.spec.ts`)

| ID     | Case |
| ------ | ---- |
| EMP-10 | My Courses lists the company's courses; search narrows them; a card opens its course |
| EMP-11 | The course page's finished-lesson count matches the employee's real progress; later lessons are locked |
| EMP-12 | A finished lesson can be reopened |
| EMP-13 | A quiz shows a failing score with a retry, then a passing score, and marks the lesson done |
| EMP-14 | Quiz choices tell screen readers whether they are selected |

### Lesson flow (`employee/lesson-flow.spec.ts`, needs Google Chrome)

| ID     | Case |
| ------ | ---- |
| EMP-15 | At video end the quiz opens and scrolls into view; passing it counts down "Up next" and the next lesson starts playing on its own; "Play now" skips the countdown |
| EMP-16 | A lesson without a quiz goes straight to "Up next" at video end, and Cancel keeps the learner on the lesson |

### Resuming a video (`employee/resume-video.spec.ts`, needs Google Chrome)

| ID     | Case |
| ------ | ---- |
| EMP-17 | Closing the tab partway through a lesson video: after signing in again it resumes where it stopped |
| EMP-18 | Signing out partway through: after signing in again it resumes where it stopped |
| EMP-19 | Going to another page partway through and back resumes there; "Start over" goes back to 0:00 |

### Progress, notifications and profile (`employee/progress-profile.spec.ts`)

| ID     | Case |
| ------ | ---- |
| EMP-20 | My Progress lists every course |
| EMP-21 | Notifications shows the employee's own deadline alerts and nobody else's |
| EMP-22 | A course's presenter page opens |
| EMP-23 | Password change checks length and matching before sending; show/hide works |
| EMP-24 | A wrong current password is refused and the session stays valid |

### Rewatching finished lessons (`employee/rewatch.spec.ts`)

| ID     | Case |
| ------ | ---- |
| EMP-25 | With the employee rewatch limit at 0, a finished lesson says so and its video is refused |
| EMP-26 | With no limit (the default), a finished lesson plays again straight away |
| EMP-27 | With a limit of 2, the page asks first; each "Watch again" uses one, a reload part-way doesn't, and after two it closes |
| EMP-28 | The admin sets a limit in Settings, it's saved and shown after a reload, and "No limit" clears it |

### Phone (`employee/mobile.spec.ts`, Pixel 7)

| ID     | Case |
| ------ | ---- |
| EMP-30 | No employee page scrolls sideways; the menu opens and navigates |

### Sign-up (`auth/register.spec.ts`)

| ID     | Case |
| ------ | ---- |
| REG-01 | The department list is the chosen company's own departments; changing company swaps the list and clears the choice |
| REG-02 | The department endpoint is public and returns nothing for an unknown company |
| REG-03 | Signing up with a department, or without one, both go through and are stored that way |

### App shell (`shell/top-bar.spec.ts`, `shell/app-shell-mobile.spec.ts`)

| ID      | Case |
| ------- | ---- |
| SHELL-01 | On a phone, for admin, HR and an employee: the menu, notification and profile buttons are all 40×40, the logo replaces the breadcrumb, nothing scrolls sideways, the end of every page scrolls into view with the top bar still on screen, and the menu opens |
| SHELL-02 | On a desktop the breadcrumb shows the path, and the bell and avatar are 40×40 |
| QUIZ-M1 | On a phone the admin quiz editor keeps every control inside its question card, answers stay readable, and Save stays on screen |

### API security (`employee/security.spec.ts`)

What an employee, or someone not signed in, must never be able to do whatever the browser sends.

| ID     | Case |
| ------ | ---- |
| SEC-00 | Sign-in tokens can't be obtained for someone else's email without a password (single sign-on callback) |
| SEC-01 | Nobody can look up a user by email without signing in |
| SEC-02 | Courses, lessons, quizzes and presenters need a signed-in user |
| SEC-03 | An employee can't read or change another employee's progress or schedule |
| SEC-04 | Quiz answers are never sent to employees |
| SEC-05 | A quiz can't be passed by claiming a score |
| SEC-06 | A lesson video can't be marked watched without watching it |
| SEC-07 | A quiz can't be taken before its lesson video is watched |
| SEC-08 | The server grades wrong answers as a fail, whatever score the browser claims |
| SEC-09 | A lesson that isn't released yet can't be played or have watch time recorded |
| SEC-10 | Draft and unassigned courses are invisible to employees |
| SEC-11 | HR and admin APIs refuse employees |
| SEC-12 | An employee's alerts are only their own |
| SEC-13 | Watch progress can't be fast-forwarded with a burst of requests (needs an uploaded video) |
| SEC-14 | Five wrong passwords pause the account, even for the right password |

### Lesson video review, Admin and HR (`staff/video-review.spec.ts`)

Needs `E2E_CHROMIUM` set to Google Chrome (H.264).

| ID     | Case |
| ------ | ---- |
| VID-01 | The review API lets admins fast-forward but not HR, and refuses employees and visitors |
| VID-02 | An admin previews a lesson and can fast-forward; no watch progress is sent |
| VID-03 | HR watches a lesson without fast-forward, can rewind, and no lesson watch progress is sent |
| VID-04 | The employee lesson player still snaps a fast-forward back |
| VID-05 | HR rewatch limit: at 0 a lesson HR has watched to the end is refused, at 1 HR may start it once more; admins are never limited |
