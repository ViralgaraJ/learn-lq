# Load test

Finds how many employees staging can serve at once. [k6](https://k6.io) adds users step by
step (5%, 10%, 20%, 35%, 50%, 75%, 100% of `MAX_USERS`; one minute up, two minutes held) and
stops by itself when the site can't keep up. The number of users at that moment is the limit.

It stops when, for a full minute:

| What | Limit |
| --- | --- |
| Failed requests | 5% or more |
| Page load (p95) | over 4 s |
| API call (p95) | over 2 s |
| Video segment (p95) | over 6 s (a 6-second segment that takes longer means the video stalls) |

## What a user does

- **browse**: dashboard, announcements, series list, one series, progress, with 2–8 s between pages.
- **video**: opens a lesson and streams about a minute of it (10 HLS segments) at real speed,
  through the same backend proxy the player uses.
- **mixed** (default): 70% browse, 30% video.

Not covered: sign-in under load (each account signs in once at the start), quizzes, and
video progress heartbeats. Many users share each account, and heartbeats from one account
all lock the same row, so they would measure contention real users never cause.

## Run it (GitHub Actions)

1. Add two repository secrets (Settings → Secrets and variables → Actions):
   - `LOADTEST_EMAILS`: EMPLOYEE accounts on staging, comma-separated. The more, the better;
     at least one per 30 users is a fair spread. Each must be below its device limit.
   - `LOADTEST_PASSWORD`: their password (the same for all).
2. Staging must accept GitHub's runners: `bash deploy/ec2/allow-my-ip.sh --everyone` if it's
   allow-listed. Put it back afterwards.
3. Actions → **Load test** → Run workflow. It takes up to about 25 minutes.
4. The result is in the run log and in the `load-test-results` artifact:
   - `k6.txt`: the limit line, response times, failures, and which threshold was crossed.
   - `host.txt`: the staging host every 15 s: CPU (`st` is steal: the t3 ran out of CPU
     credits), free memory, swap, and each container's CPU and memory. This says what ran
     out first.

The runners are in the US and staging is in Mumbai, so every request carries about 0.25 s of
travel. Response times read a little high; the limit itself is still the server's.

## Run it from your computer

```bash
mkdir -p loadtest/results
k6 run -e LT_EMAILS=a@acme.com,b@acme.com -e LT_PASSWORD='...' -e MAX_USERS=100 loadtest/lms.js
```

Only for small numbers: a home connection runs out long before the server does, especially
with video.

## Before you run it

- **Never production.** The script refuses `spaizetrans.com`. Staging is the same size (t3.small).
- Staging is slow or down for everyone while the test runs. Tell the team.
- A t3 that runs flat out uses up its CPU credits. Afterwards it may stay slower for a while
  until they build up again (or, in unlimited mode, AWS charges a few cents for the extra).
