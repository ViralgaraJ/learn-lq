# End-to-end tests

Real-browser and API tests for the employee site, run with [Playwright](https://playwright.dev).

## Running

The tests expect a **freshly seeded** stack (they use the demo accounts and change some of
their progress, so run them against a new database each time):

```bash
# 1. Backend on a new database with demo data (SEED_ENABLED=true, MAIL_ENABLED=false)
# 2. Frontend pointing at it
# 3. Then:
cd lms-frontend-clean
npx playwright install chromium        # once
E2E_BASE_URL=http://localhost:3000 E2E_API_URL=http://localhost:8081 npm run test:e2e
```

| Variable       | Meaning                                  | Default                 |
| -------------- | ---------------------------------------- | ----------------------- |
| `E2E_BASE_URL` | Frontend                                 | `http://localhost:3000` |
| `E2E_API_URL`  | Backend                                  | `http://localhost:8081` |
| `E2E_CHROMIUM` | A Chromium binary to use instead of Playwright's own | (Playwright's)  |

A failed test keeps a screenshot and a trace in `e2e-results/`; the HTML report is in
`e2e-report/` (`npx playwright show-report e2e-report`).

Employees may be signed in on one device at a time, so the tests run one after another.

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

### Progress, notifications and profile (`employee/progress-profile.spec.ts`)

| ID     | Case |
| ------ | ---- |
| EMP-20 | My Progress lists every course |
| EMP-21 | Notifications shows the employee's own deadline alerts and nobody else's |
| EMP-22 | A course's presenter page opens |
| EMP-23 | Password change checks length and matching before sending; show/hide works |
| EMP-24 | A wrong current password is refused and the session stays valid |

### Phone (`employee/mobile.spec.ts`, Pixel 7)

| ID     | Case |
| ------ | ---- |
| EMP-30 | No employee page scrolls sideways; the menu opens and navigates |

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
