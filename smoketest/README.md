# Smoke test

Quick checks that the important parts of LearnIQ work on a live site, plus one real email.
Run it after every production deploy: **Actions → Smoke test → Run workflow**, pick
`production`, and leave the email empty to use the `SMOKE_EMAIL` repo variable, or type
your own. It takes about two minutes.

## What it checks

| Area | Checks |
|---|---|
| Public | login and forgot-password pages load, the API answers, signed-out API calls are refused, a wrong password is rejected |
| Employee | signs in, dashboard, `/auth/me`, series list, a series page, progress, a lesson video plays (manifest and first segment), announcements, presenters, kept out of admin APIs |
| HR | signs in and dashboard, sees their employee, analytics |
| Admin | signs in and dashboard, companies, course overview |
| Email | delivery is on and in the expected mode (`LIVE` on production, `SANDBOX` on staging); a password reset to the employee goes out through SES and shows as **SENT** in the outbox |
| Session | signing out ends the session |

Each run makes a temporary **Smoke Test (temporary)** company directly in the database,
with `smoke-admin@smoketest.invalid`, `smoke-hr@smoketest.invalid` and an employee at
`you+smoke<run id>@yourdomain`. They all share a random password that never leaves the
runner. The company, its users and their activity-log entries are deleted at the end, even
if a check fails or the run is cancelled. The password-reset email lands in your inbox. It's
a test email, so you don't need to click it.

On staging, the email check is skipped unless the employee's address is on
`MAIL_SANDBOX_ALLOW`. Plus-addresses don't match an exact address there, so add
`@yourdomain` to the list if you want the check to run.

## When a check fails

The run's summary page lists every check with its error. For email:

- `delivery is OFF`: `MAIL_ENABLED` isn't `true` in Parameter Store, or `MAIL_HOST` is empty. Fix it, then **Deploy production** again.
- `mail mode is SANDBOX`: set `MAIL_MODE=live` for production.
- `FAILED: 535 …`: `MAIL_USERNAME` / `MAIL_PASSWORD` are wrong.
- `FAILED: … not verified` / `Email address is not verified`: SES is still in the sandbox for this region (ap-south-1).

To run it from your own machine against accounts you already have:

```bash
BASE_URL=https://staging.spaizetrans.com SMOKE_PASSWORD=… SMOKE_EMPLOYEE=… EXPECT_MAIL_MODE=SANDBOX node smoketest/smoke.mjs
```

That run expects the admin and HR to be `smoke-admin@` and `smoke-hr@smoketest.invalid`. Without them, only the public and employee checks pass.
