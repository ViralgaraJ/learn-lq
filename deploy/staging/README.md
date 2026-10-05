# Staging runbook

Staging runs on one EC2 server in AWS Sydney (`ap-southeast-2`), account
`901486127334` ("Fresh Canvas"). Every merge to `main` is deployed automatically.

| | |
|---|---|
| URL | https://learniq.viralgaraj.com (Elastic IP `54.253.57.69`; only allow-listed IPs, see [Access](#access)) |
| Server | EC2 `learniq-staging` (`i-04e53cbaa3e84208b`), t3.small, Amazon Linux 2023, 30 GB gp3 |
| Stack | `docker-compose.yml` in this folder: Postgres 16, backend, frontend, Caddy (HTTPS on 443, redirect on 80) |
| Images | ECR `learniq-backend`, `learniq-frontend`, tagged with the full commit SHA |
| Secrets | SSM Parameter Store `/learniq/staging/*` (DB password, JWT, NextAuth, internal API key) |
| Videos | S3 `learniq-staging-videos-901486127334` (private, streamed through the backend) |
| Backups, deploy files | S3 `learniq-staging-ops-901486127334` |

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

The security group `sg-034b4cbb679ce8620` leaves ports 80 and 443 open to everyone, because
Let's Encrypt has to reach the server to issue and renew the certificate. Who gets the site is
decided by Caddy (`caddy/Caddyfile`) from the `ALLOWED_IPS` parameter. Port 80 only redirects to HTTPS.

Staging is currently **open to everyone** (`ALLOWED_IPS` contains `everyone`). Run
`bash allow-my-ip.sh --only-listed` to let in only the listed IPs (everyone else sees a 403 page),
and `bash allow-my-ip.sh --everyone` to open it again.

Use the helper script (it needs the AWS CLI signed in to Fresh Canvas with `aws login`). Each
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
`https://learniq.viralgaraj.com`) and renews it by itself. The certificate lives in the
`caddy_data` Docker volume. If it can't be issued, `sudo docker compose logs caddy` on the server
says why; usually port 80 or 443 is closed in the security group, or the DNS A record is wrong.

## Shell on the server

There's no SSH. Use SSM Session Manager: AWS console → **EC2** → the instance → **Connect** →
**Session Manager**, or `aws ssm start-session --target i-04e53cbaa3e84208b` (needs the
Session Manager plugin). Then:

```bash
cd /opt/learniq
sudo docker compose ps
sudo docker compose logs --tail 100 backend
```

## Domain

`learniq.viralgaraj.com` is a subdomain of `viralgaraj.com`, whose DNS is hosted at LankaHost
(`dns70-72.lankahost.net`) and edited in cPanel → **Zone Editor**. Records for staging:

| Type | Name | Value |
|---|---|---|
| A | `learniq.viralgaraj.com` | `54.253.57.69` |
| CNAME ×3 | `<token>._domainkey.learniq.viralgaraj.com` | `<token>.dkim.amazonses.com` (SES DKIM, values in SES → Identities) |

Don't create the subdomain with cPanel's **Subdomains** page; that points it at the LankaHost server.
The site's address is also in Parameter Store as `PUBLIC_URL` (`https://learniq.viralgaraj.com`, used
for NextAuth, CORS, the links in emails and Caddy's certificate), so the site only works on this domain.
Opening the bare IP redirects to it.

## Email (AWS SES)

The backend sends email over SMTP through Amazon SES in `ap-southeast-2`, from
`LearnIQ <no-reply@learniq.viralgaraj.com>`. The SES domain identity `learniq.viralgaraj.com`
is verified with Easy DKIM, and the SES account has **production access** (50,000 emails a day,
14 a second), so recipients don't need to be verified in SES.

Staging runs in **live mode**: every real user is emailed. The seeded demo accounts are marked
"never email" and are logged as not sent. To limit email to a few addresses again, set
`MAIL_MODE=sandbox` and `MAIL_SANDBOX_ALLOW` in Parameter Store.

Settings live in Parameter Store next to the other secrets:

| Parameter (`/learniq/staging/…`) | Type | Value |
|---|---|---|
| `MAIL_ENABLED` | String | `true` (set `false` to stop all email) |
| `MAIL_MODE` | String | optional: `live` (default) or `sandbox` |
| `MAIL_HOST` | String | `email-smtp.ap-southeast-2.amazonaws.com` |
| `MAIL_PORT` | String | `587` |
| `MAIL_USERNAME` | String | SES SMTP username (access key ID of IAM user `learniq-staging-ses-smtp`) |
| `MAIL_PASSWORD` | SecureString | SES SMTP password |
| `MAIL_FROM` | String | `LearnIQ <no-reply@learniq.viralgaraj.com>` |
| `MAIL_SANDBOX_ALLOW` | String | only used in sandbox mode: comma-separated addresses or `@domains` |

The IAM user `learniq-staging-ses-smtp` has one inline policy, `AmazonSesSendingAccess`, which allows
only `ses:SendRawEmail`. The organisation's service control policy blocks the IAM console's policy
validation, so change that policy with `aws iam put-user-policy` in CloudShell.

After changing a parameter, run **Deploy staging** by hand (leave **image_tag** empty) so
`deploy.sh` rewrites `/opt/learniq/.env` and restarts the backend. Delivery results show in
Admin → Email alerts → **Email log**, and in `sudo docker compose logs backend | grep -i mail` on the
server. A `535 Authentication Credentials Invalid` error there means `MAIL_USERNAME` or
`MAIL_PASSWORD` is wrong.

## Backups and restore

A nightly `pg_dump` runs at 19:30 UTC (01:00 Sri Lanka) and goes to
`s3://learniq-staging-ops-901486127334/backups/lms-YYYYMMDD.sql.gz`. Each backup is kept 14 days.

To restore (this replaces all staging data), in a Session Manager shell:

```bash
cd /opt/learniq
aws s3 cp s3://learniq-staging-ops-901486127334/backups/lms-YYYYMMDD.sql.gz /tmp/db.sql.gz --region ap-southeast-2
sudo docker compose stop backend frontend
sudo docker compose exec -T db psql -U lms -d postgres -c "DROP DATABASE lms WITH (FORCE)" -c "CREATE DATABASE lms OWNER lms"
gunzip -c /tmp/db.sql.gz | sudo docker compose exec -T db psql -U lms -d lms
sudo docker compose start backend frontend
```

Videos in S3 aren't part of the database backup.

## Alerts

All alerts go to the SNS topic `learniq-staging-alerts`, which emails the subscribed address. Each
subscriber must click **Confirm subscription** in the first email from AWS.

| Alarm | Fires when | Automatic action |
|---|---|---|
| `learniq-staging-site-down` | the site doesn't answer on the server for 10 minutes (checked every 5 min by `/usr/local/bin/learniq-site-check`), or the server stops reporting | none |
| `learniq-staging-server-unresponsive` | EC2 instance status check fails for 3 minutes (OS hung, out of memory) | reboot |
| `learniq-staging-host-failed` | EC2 system status check fails for 2 minutes (AWS hardware or network) | recover onto healthy hardware |

AWS Budget `learniq-monthly` ($30/month, before credits) emails when actual spend passes 80%
or the forecast passes 100%.

## Cost (Sydney on-demand prices, 24/7)

| Item | Per month |
|---|---|
| t3.small ($0.0264/h) | ~$19.30 |
| Public IPv4 / Elastic IP ($0.005/h) | ~$3.65 |
| 30 GB gp3 ($0.096/GB-month) | ~$2.90 |
| S3, CloudWatch, Parameter Store | < $1 |
| **Total** | **~$26** |

The account is on the AWS **Free plan**: $100 of credits, ending **2027-03-25** or when the credits
run out, whichever comes first. The account then closes automatically unless it has been upgraded
to a paid plan (Billing console → **Upgrade plan**).

## Rebuilding the server from scratch

The server's first-boot setup is `user-data.sh` (Docker, Compose, 2 GB swap, backup and site-check
cron jobs). To replace the server: launch a t3.small from the latest Amazon Linux 2023 AMI with
this user data, instance profile `learniq-staging-ec2`, security group `sg-034b4cbb679ce8620`,
IMDSv2 with hop limit 2, and tags `Name=learniq-staging`, `project=learniq`. Then attach Elastic IP
`54.253.57.69` (`eipalloc-0ebcef9380b4b9f48`) and run **Deploy staging** by hand. The new
server starts with an empty database (demo data is re-seeded), so restore a backup if needed.
IAM for the role and the GitHub user is set by `setup-staging-iam.sh`, which is kept outside the
repo because it needs an admin to run it.
