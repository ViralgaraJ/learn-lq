# Staging and production runbook

Staging and production each run on one EC2 server in AWS Mumbai (`ap-south-1`), in the client's account
`517973842310` (Spaize Trans), from the same files in this folder. Every merge to `main` is deployed to
staging automatically; production is only deployed by hand (see [Production](#production)).
Sign in to the AWS CLI with `aws login --profile learniq-client`; the scripts in this folder use that profile.

Each server knows which one it is from `/opt/learniq/environment` (`staging` or `production`, written at first
boot by `user-data.sh`); `deploy.sh` and `apply-allowlist.sh` then read `/learniq/<environment>/*` from Parameter Store.
Most of this runbook is written for staging; production works the same way with `production` in the names.

## Staging

| | |
|---|---|
| URL | https://staging.spaizetrans.com (Elastic IP `13.127.105.141`; see [Domain](#domain)) |
| Server | EC2 `learniq-staging` (`i-090a7142e5c7bd2a8`), t3.small, Amazon Linux 2023, 30 GB gp3 (encrypted) |
| Stack | `docker-compose.yml` in this folder: Postgres 16, backend, frontend, Caddy (HTTPS on 443, redirect on 80) |
| Images | ECR `learniq-backend`, `learniq-frontend`, tagged with the full commit SHA |
| Secrets | SSM Parameter Store `/learniq/staging/*` (DB password, JWT, NextAuth, internal API key) |
| Videos | S3 `learniq-staging-videos-517973842310` (private, streamed through the backend) |
| Backups, deploy files | S3 `learniq-staging-ops-517973842310` |
| GitHub → AWS | OIDC, no stored keys: roles `learniq-github-push` (main branch) and `learniq-github-deploy-staging` (`staging` environment), repo variables `AWS_PUSH_ROLE_ARN`, `AWS_DEPLOY_STAGING_ROLE_ARN` |

## Production

| | |
|---|---|
| URL | https://spaizetrans.com (`www.spaizetrans.com` redirects to it; Elastic IP `13.127.236.79`) |
| Server | EC2 `learniq-production` (`i-063dd7dafb5f1a0b7`), t3.small, Amazon Linux 2023, 30 GB gp3 (encrypted), termination protection on |
| Secrets, settings | SSM Parameter Store `/learniq/production/*`; also `SEED_ENABLED=false` (no demo data), `REDIRECT_FROM=www.spaizetrans.com`, `ALLOWED_IPS=everyone` |
| Admin sign-in | the owner's admin account (ask the project owner); its password is kept by the owner and is not stored in AWS |
| Videos | S3 `learniq-production-videos-517973842310` |
| Backups, deploy files | S3 `learniq-production-ops-517973842310` (nightly backup at 19:30 UTC, kept 14 days) |
| Security group | `sg-0d96cb659578c0231` (80/443 open) |
| GitHub → AWS | role `learniq-github-deploy-production`, trusted only for jobs in the `production` environment, which only allows the `main` branch; repo variable `AWS_DEPLOY_PRODUCTION_ROLE_ARN` |
| Alarms | `learniq-production-site-down`, `-server-unresponsive`, `-host-failed` (same as staging, metric namespace `LearnIQ/Production`) |

To deploy: check the commit on staging first, then GitHub → **Actions** → **Deploy production** → **Run workflow**
on `main`. Leave **image_tag** empty to deploy the latest commit on `main`, or paste a full commit SHA (also how
to roll back). The workflow runs `deploy.sh` on the server, checks `https://spaizetrans.com/auth/login`
from outside, and then runs the smoke test against the live site (see `smoketest/README.md`); staging deploys
end with the same smoke test.

Production started on 2026-10-24 from a copy of staging's content (series, lessons, videos, quizzes, presenters,
settings) with all demo companies, users and progress removed; only the admin account was kept.

## How a deploy happens

```
PR merged to main
  -> CI                (tests, migration check, Docker builds)
  -> Push images       (build + push both images to ECR as :<sha>)
  -> Deploy staging    (copy this folder to S3, run deploy.sh on the server via SSM)
```

`deploy.sh` runs on the server. It writes `/opt/learniq/.env` from Parameter Store, writes
`caddy/allowlist.caddy` from `ALLOWED_IPS`, runs `docker compose pull` and `up -d`, reloads Caddy, and waits until
`http://localhost/` answers. If the site doesn't
come up, the workflow fails and prints the backend and frontend logs. No SSH port is open.

The deployed commit is in `/opt/learniq/deployed-tag` on the server, and in the
**Deploy staging** run on GitHub (Actions tab).

## Roll back to an earlier version

Every commit that went through **Push images** is still in ECR (the last 10 per repo are kept).

1. GitHub → **Actions** → **Deploy staging** → **Run workflow**.
2. In **image_tag**, paste the **full** commit SHA to go back to (from the commit list on `main`,
   or an earlier successful **Deploy staging** run).
3. **Run workflow**. It takes about 2 minutes.

The database isn't rolled back. Flyway migrations only go forward, so an older backend
has to work with the newer schema. If a migration broke data, restore a backup (below)
instead.

To fix forward instead, revert the bad commit on `main`. The normal pipeline then deploys the revert.

## Access

The security group `sg-01ade852806737f04` leaves ports 80 and 443 open to everyone, because
Let's Encrypt has to reach the server to issue and renew the certificate. Who gets the site is
decided by Caddy (`caddy/Caddyfile`) from the `ALLOWED_IPS` parameter. Port 80 only redirects to HTTPS.

Staging is currently **open to everyone** (`ALLOWED_IPS` contains `everyone`). Run
`bash allow-my-ip.sh --only-listed` to let in only the listed IPs (everyone else sees a 403 page),
and `bash allow-my-ip.sh --everyone` to open it again.

Use the helper script (it needs the AWS CLI signed in with `aws login --profile learniq-client`). Each
change is applied on the server within a few seconds, without a deploy:

```bash
bash allow-my-ip.sh                    # allow this computer's current IP (as "me")
bash allow-my-ip.sh 112.134.1.2 Kasun  # allow a teammate; replaces their previous IP
bash allow-my-ip.sh --remove Kasun
bash allow-my-ip.sh --list
bash allow-my-ip.sh --everyone         # open to all IPs (the list is kept)
bash allow-my-ip.sh --only-listed      # back to listed IPs only
```

A teammate finds their IP at https://checkip.amazonaws.com. Home and mobile IPs change
from time to time, so if staging shows the 403 page for someone, add their new IP.

`ALLOWED_IPS` is a plain String parameter like `everyone,me=112.134.1.2,Kasun=112.134.9.9`. On the
server, `apply-allowlist.sh` turns it into `caddy/allowlist.caddy` and reloads Caddy.

The app has demo data (`SEED_ENABLED=true`). The demo accounts were seeded with the password
`password`, and the seeder never resets them, so while staging is public, change the passwords of
the demo admin (`admin@company.com`) and HR accounts, or deactivate the accounts you don't use.

### HTTPS

Caddy gets the certificate for the host name in `PUBLIC_URL` (which must be
`https://staging.spaizetrans.com`) and renews it by itself. The certificate lives in the
`caddy_data` Docker volume. If it can't be issued, `sudo docker compose logs caddy` on the server
says why; usually port 80 or 443 is closed in the security group, or the DNS A record is wrong.

## Shell on the server

There's no SSH. Use SSM Session Manager: AWS console → **EC2** → the instance → **Connect** →
**Session Manager**, or `aws ssm start-session --profile learniq-client --region ap-south-1 --target i-090a7142e5c7bd2a8` (needs the
Session Manager plugin). Then:

```bash
cd /opt/learniq
sudo docker compose ps
sudo docker compose logs --tail 100 backend
```

## Two-factor sign-in (admins)

Admins sign in with email, password and a 6-digit code from an authenticator app
(Google Authenticator, Microsoft Authenticator, 1Password…). HR and employees are
not affected. The authenticator secrets are encrypted with `MFA_ENCRYPTION_KEY`.

**Turn it on** (once per environment; swap `production` for `staging`):

```bash
KEY=$(openssl rand -base64 32)
aws ssm put-parameter --name /learniq/production/MFA_ENCRYPTION_KEY \
  --type SecureString --value "$KEY"
unset KEY
```

Then redeploy. Keep the key safe: losing or changing it locks every admin out of
2FA (they would each need a reset, below). Never rotate it casually.

**What happens next:** the next time each admin signs in, after the password they
see a QR code to scan, confirm one code, and get 10 one-time recovery codes to
save. From then on every admin sign-in asks for a code. Admins can make new
recovery codes from their profile page.

**Fail-closed:** with no key set and nobody enrolled, 2FA is simply off. If the
key is missing or invalid while admins are enrolled, admin sign-in is refused
with "Two-factor sign-in is misconfigured" (HR and employees still sign in).
Fix the SSM parameter and redeploy.

**Reset one admin** (lost phone and lost recovery codes), on the instance:

```bash
cd /opt/learniq
sudo docker compose exec -T db psql -U lms -d lms <<'SQL'
DELETE FROM mfa_recovery_codes WHERE user_id = (SELECT id FROM users WHERE email = 'admin@example.com');
UPDATE users SET mfa_secret_enc = NULL, mfa_enabled_at = NULL, mfa_last_step = NULL
 WHERE email = 'admin@example.com';
SQL
```

They set up a new authenticator at their next sign-in.

## Domain

`staging.spaizetrans.com` is an A record → `13.127.105.141` in the Route 53 hosted zone `spaizetrans.com`
(`Z0256757104MPIPER7OK3`, client account). The domain is registered through LankaHost; its nameservers there point
at the zone's four `awsdns` servers, so all records (staging, production, email) are managed in Route 53, not LankaHost.

The site's address is `PUBLIC_URL` in Parameter Store (used for NextAuth, CORS, links in emails and Caddy's
certificate), so the site only works on that one name; opening the bare IP redirects to it. To move to another
name: add its A record → `13.127.105.141`, set `/learniq/staging/PUBLIC_URL` to `https://<new name>`, and run
**Deploy staging** by hand (leave **image_tag** empty). Everyone has to sign in again once.

## Email (AWS SES)

Email goes out through Amazon SES in Mumbai as `Spaize Trans <no-reply@spaizetrans.com>`. The domain
`spaizetrans.com` is a verified SES identity with DKIM (3 CNAMEs `*._domainkey`), a custom MAIL FROM domain
`mail.spaizetrans.com` (MX + SPF TXT) and DMARC `p=none` (`_dmarc` TXT), all in the Route 53 zone. The SES
account-level suppression list is on for bounces and complaints.

| | Staging | Production |
|---|---|---|
| `MAIL_ENABLED` | `true` | `false` until AWS grants SES production access, then `true` |
| `MAIL_MODE` | `sandbox`: only `MAIL_SANDBOX_ALLOW` (`viralgaraj@gmail.com,@spaizetrans.com`) is emailed | `live` |
| SMTP user | IAM user `learniq-staging-ses-smtp` | IAM user `learniq-production-ses-smtp` |

Each SMTP user may only call `ses:SendRawEmail` with a `@spaizetrans.com` sender. Its access key is turned into the
SMTP password (`MAIL_PASSWORD`, SecureString); to rotate, create a new key for that user, store the new
`MAIL_USERNAME`/`MAIL_PASSWORD`, redeploy, then delete the old key.

While the account is in the SES sandbox (200 emails/day, 1/second), SES only delivers to verified addresses and
domains. SES production access was requested on 2026-10-24 (contacts viralgaraj@gmail.com, gprstex@gmail.com).

Any change to these parameters (`/learniq/<environment>/…`) needs a manual **Deploy staging** / **Deploy production**:

| Parameter | Type | Value |
|---|---|---|
| `MAIL_ENABLED` | String | `true` (set `false` to stop all email) |
| `MAIL_MODE` | String | optional: `live` (default, every real user is emailed) or `sandbox` |
| `MAIL_HOST` | String | `email-smtp.ap-south-1.amazonaws.com` |
| `MAIL_PORT` | String | `587` |
| `MAIL_USERNAME` | String | SES SMTP username |
| `MAIL_PASSWORD` | SecureString | SES SMTP password |
| `MAIL_FROM` | String | e.g. `LearnIQ <no-reply@spaizetrans.com>` |
| `MAIL_SANDBOX_ALLOW` | String | only used in sandbox mode: comma-separated addresses or `@domains` |

The seeded demo accounts are marked "never email". A `535 Authentication Credentials Invalid` error in
`sudo docker compose logs backend | grep -i mail` means `MAIL_USERNAME` or `MAIL_PASSWORD` is wrong.

## Backups and restore

A nightly `pg_dump` runs at 19:30 UTC (01:00 Sri Lanka) and goes to
`s3://learniq-staging-ops-517973842310/backups/lms-YYYYMMDD.sql.gz`. Each backup is kept 14 days.

To restore (this replaces all staging data), in a Session Manager shell:

```bash
cd /opt/learniq
aws s3 cp s3://learniq-staging-ops-517973842310/backups/lms-YYYYMMDD.sql.gz /tmp/db.sql.gz --region ap-south-1
sudo docker compose stop backend frontend
sudo docker compose exec -T db psql -U lms -d postgres -c "DROP DATABASE lms WITH (FORCE)" -c "CREATE DATABASE lms OWNER lms"
gunzip -c /tmp/db.sql.gz | sudo docker compose exec -T db psql -U lms -d lms
sudo docker compose start backend frontend
```

Videos in S3 aren't part of the database backup.

## Alerts

All alerts go to the SNS topic `learniq-alerts`, which emails viralgaraj@gmail.com and gprstex@gmail.com. Each
subscriber must click **Confirm subscription** in the first email from AWS.

| Alarm | Fires when | Automatic action |
|---|---|---|
| `learniq-staging-site-down` | the site doesn't answer on the server for 10 minutes (checked every 5 min by `/usr/local/bin/learniq-site-check`), or the server stops reporting | none |
| `learniq-staging-server-unresponsive` | EC2 instance status check fails for 3 minutes (OS hung, out of memory) | reboot |
| `learniq-staging-host-failed` | EC2 system status check fails for 2 minutes (AWS hardware or network) | recover onto healthy hardware |

AWS Budget `learniq-monthly` ($60/month for staging and production, before credits) emails when actual spend passes 80%
or the forecast passes 100%.

## Status page and SLA

- **Public pages** (no sign-in): `https://spaizetrans.com/status` (live state, 90 days of daily uptime, incidents and
  maintenance) and `https://spaizetrans.com/sla` (the service levels: 99.5% a month, support response times, backups).
  Every sign-in page links to both.
- **How uptime is measured:** the backend writes one row a minute to `uptime_samples` while it and the database work.
  A minute without a row counts as down, so a stopped server, a crashed backend or a broken database all show up.
  Rows are kept 100 days. Video storage is checked every 5 minutes (it looks up one ready video's playlist).
  Deploys restart the backend and usually cost a minute; that minute counts, as the SLA says.
- **Posting incidents and maintenance:** Admin → **Status Page**. Notices show on `/status` and as a banner on every
  dashboard (maintenance from 48 hours before it starts). Maintenance posted at least 48 hours ahead is left out of
  the uptime figures; the form warns when it isn't. Post an update with "This resolves the incident" to close one.
- **Outside check:** the GitHub workflow **Uptime check** (`.github/workflows/uptime-check.yml`) opens the sign-in page
  and the status API from outside AWS every 10 minutes and fails after 3 tries. GitHub emails a failed scheduled run to
  whoever last changed its schedule, so whoever should be told must have changed that file last (or watch the repo's
  Actions). GitHub turns off scheduled workflows in a public repository after 60 days without commits; re-enable it
  under Actions if that happens.
- **Limits:** the status page is served by the same server, so when the whole server is down `/status` doesn't load
  either; the CloudWatch alarms and the outside check still alert. For a page that stays up when the server doesn't,
  point `status.spaizetrans.com` at an external status service later.

## Privacy, terms and data requests

- **Public pages:** `https://spaizetrans.com/privacy` (privacy notice under Sri Lanka's PDPA, No. 9 of 2022) and
  `https://spaizetrans.com/terms` (terms of use). Every sign-in page links to them, and the set-password and sign-up
  forms say that continuing accepts them. The client organisation is the data controller; the platform is its processor.
- **"Give me my data":** anyone signed in can use **Download my data** on their profile page (a JSON file). Admins can
  download anyone's under Admin → **Users** → the person → **Download their data**.
- **"Delete my data":** the request comes through the organisation's HR, then an admin deletes the account (Admin →
  **Users** → **Delete user**). That removes their progress, quiz answers, feedback and sign-in history (cascade), deletes
  emails to them from the outbox, and replaces their name, email, IP and device in the HR activity log and seat records
  with "Deleted user" / `[deleted]`. HR can only deactivate.
- **A company leaves:** Admin → **Companies** → the company → **Download all data (ZIP)** (company.json, people.csv,
  one JSON per person; give it to the client), then **Erase company** and type its exact name. This deletes every
  account, the company's settings, announcements, seat records and its HR activity log. Series stay in the catalog.
  Not possible for the admins' own company.
- **Backups:** erased data stays in the nightly backups until they expire (14 days). Don't restore a backup older than
  an erasure without erasing that person or company again afterwards.

## Cost (Mumbai on-demand prices, 24/7)

| Item | Per month |
|---|---|
| t3.small ($0.0224/h) | ~$16.35 |
| Public IPv4 / Elastic IP ($0.005/h) | ~$3.65 |
| 30 GB gp3 ($0.0912/GB-month) | ~$2.74 |
| S3 (~2.2 GB videos), CloudWatch, Parameter Store, CloudTrail | ~$1 |
| **Total** | **~$24** |

Video traffic to the internet is $0.1093/GB after the first 100 GB a month, which are free. The account is on a
paid plan with $100 of AWS credits, which are used first.

## Rebuilding the server from scratch

The AWS setup is scripted in `D:\LearnIQ-CICD-scripts\client\` (kept outside the repo; an admin runs them):
`01-foundation.sh` (CloudTrail, GitHub OIDC, ECR), `02-staging.sh` (buckets, IAM roles, security group,
Elastic IP, secrets, server, alarms) and `03-production.sh` (the same for production, plus the Route 53 records and
the GitHub `production` environment). All are safe to re-run. `02-staging.sh` launches a t3.small from the latest
Amazon Linux 2023 AMI with `user-data.sh` (Docker, Compose, 2 GB swap, backup and site-check cron jobs), instance
profile `learniq-staging-ec2`, IMDSv2 with hop limit 2, and tags `Name=learniq-staging`, `project=learniq`,
`environment=staging`, then attaches the Elastic IP. After that, run **Deploy staging** by hand. A new server starts
with an empty database (demo data is re-seeded), so restore a backup if needed.
