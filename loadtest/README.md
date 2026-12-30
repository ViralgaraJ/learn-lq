# Load test

Finds how many employees staging or production can serve at once. [k6](https://k6.io) adds users step by
step (5%, 10%, 20%, 35%, 50%, 75%, 100% of `MAX_USERS`; one minute up, two minutes held) and
stops by itself when the site can't keep up. The number of users at that moment is the limit.

It stops when, for a full minute:

| What | Limit |
| --- | --- |
| Failed requests | 5% or more |
| Page load (p95) | over 4 s |
| API call (p95) | over 2 s |
| Video segment (p95) | over 6 s (a 6-second segment that takes longer means the video stalls) |
| Sign-in (p95) | over 4 s |
| Saving a quiz attempt or video progress (p95) | over 2 s |

## What a user does

- **browse**: dashboard, announcements, series list, one series, progress, with 2–8 s between pages.
- **video**: opens a lesson and streams about a minute of it (10 HLS segments) at real speed,
  through the same backend proxy the player uses.
- **mixed** (default): 70% browse, 30% video.

Those three share 20 accounts that sign in once at the start. The next three give every user
their own account and use shorter steps (30 s up, 1 minute held, about 10 minutes in all):

- **signin**: people arriving. Sign-in page, sign-in, dashboard. `MAX_USERS` is the number of
  sign-ins **a minute**.
- **quiz**: opens a lesson's quiz, answers it in 10–20 s, submits, and checks that earlier
  attempts are still there. The accounts start with every video already watched.
- **progress**: the player's progress save, every 8 seconds, without streaming the video.

`lost_saves` must be 0: it counts saves the site confirmed that were missing later.

## Run it (GitHub Actions)

Actions → **Load test** → Run workflow, then pick:

- **target**: `staging` or `production`. For production, also type `production` in **confirm**.
- **max_users**: the top of the ramp (300). The test stops earlier if the site can't keep up.
- **scenario**: `mixed`, `browse`, `video`, `signin`, `quiz` or `progress`.

It takes up to about 30 minutes, and on its own:

1. On production, backs the database up to `s3://learniq-production-ops-517973842310/backups/lms-before-loadtest-<run id>.sql.gz`.
2. Creates the company **Load Test (temporary)** with 20 employees, or one per user (`lt-001@loadtest.invalid` …),
   all series assigned, started a year ago. The password is new and random every run, and
   only its hash reaches the server. Their email is suppressed, so nothing is ever sent.
3. Records the host's CPU and memory, and runs k6.
4. Checks the site every few seconds for 3 more minutes. If it goes down, **the run fails**
   (the server can crash just after the test ends). Reaching the limit doesn't fail the run;
   k6 not finishing the test (a failed sign-in, for example) does.
5. Deletes that company, its accounts and everything they did (sessions, progress, activity
   log), even if the test failed or was cancelled. Real companies aren't touched.
   `loadtest/accounts.sh` does steps 1, 2 and 5.

No secrets are needed. Staging must accept GitHub's runners: `bash deploy/ec2/allow-my-ip.sh
--everyone` if it's allow-listed, and put it back afterwards.

The result is in the run log and in the `load-test-results-<target>` artifact:

- `k6.txt`: the limit line, response times, failures, and which threshold was crossed.
- `host.txt`: the host every 15 s: CPU (`st` is steal: the t3 ran out of CPU credits), free
  memory, swap, and each container's CPU and memory. This says what ran out first.
- `site.txt`: whether the site stayed up after the test.

The runners are in the US and the servers in Mumbai, so every request carries about 0.25 s of
travel. Response times read a little high; the limit itself is still the server's.

If a run ever stops before step 5 (the runner itself died), run `bash
/opt/learniq/loadtest/accounts.sh delete` on the host, or run the workflow again: step 2
replaces any leftover load-test company and step 5 then removes it.

## Run it from your computer

```bash
mkdir -p loadtest/results
k6 run -e LT_EMAILS=a@acme.com,b@acme.com -e LT_PASSWORD='...' -e MAX_USERS=100 loadtest/lms.js
```

Only for small numbers: a home connection runs out long before the server does, especially
with video.

## Before you run it

- **Production:** real users are affected. The site gets slow and may stop answering for a
  few minutes when the limit is reached. Run it at night (Sri Lanka time) when no one is
  training, and tell the client first. The 5-minute site check may raise its alarm; that's
  expected during the test.
- During the test the admin pages show the **Load Test (temporary)** company. It's gone afterwards.
- A t3 that runs flat out uses up its CPU credits. Afterwards it may stay slower for a while
  until they build up again (or, in unlimited mode, AWS charges a few cents for the extra).
