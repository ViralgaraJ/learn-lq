#!/usr/bin/env bash
# First-boot setup for a LearnIQ EC2 host (Amazon Linux 2023): Docker + Compose,
# 2 GB swap (t3.small has 2 GB RAM for Postgres, Java, Next.js and ffmpeg), and a
# nightly database backup to the ops bucket, and a 5-minute site check that feeds the
# learniq-<environment>-site-down CloudWatch alarm. Deploys are done later via SSM.
set -euxo pipefail
# staging or production; the launch script (02-staging.sh / 03-production.sh) sets it.
ENVN=staging

dnf install -y docker cronie
systemctl enable --now docker crond
mkdir -p /usr/libexec/docker/cli-plugins
curl -fsSL -o /usr/libexec/docker/cli-plugins/docker-compose \
  https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64
chmod +x /usr/libexec/docker/cli-plugins/docker-compose

if [ ! -f /swapfile ]; then
  dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap defaults 0 0' >> /etc/fstab
fi

mkdir -p /opt/learniq
echo "$ENVN" > /opt/learniq/environment
cat > /etc/cron.d/learniq-db-backup <<'CRON'
# Nightly Postgres dump to S3 (kept 14 days by the bucket lifecycle rule).
30 19 * * * root cd /opt/learniq && OPS=$(grep '^OPS_BUCKET=' .env | cut -d= -f2) && docker compose exec -T db pg_dump -U lms lms | gzip | aws s3 cp - "s3://$OPS/backups/lms-$(date -u +\%Y\%m\%d).sql.gz" --region ap-south-1
CRON

# Site check: SiteUp=1/0 to CloudWatch every 5 minutes (alarm: learniq-<environment>-site-down),
# namespace LearnIQ/Staging or LearnIQ/Production.
cat > /usr/local/bin/learniq-site-check <<'SH'
#!/usr/bin/env bash
E=$(cat /opt/learniq/environment 2>/dev/null || echo staging)
if curl -fsS -o /dev/null --max-time 20 http://localhost/auth/login; then V=1; else V=0; fi
aws cloudwatch put-metric-data --region ap-south-1 --namespace "LearnIQ/${E^}" --metric-name SiteUp --value $V
SH
chmod +x /usr/local/bin/learniq-site-check
echo '*/5 * * * * root /usr/local/bin/learniq-site-check >/dev/null 2>&1' > /etc/cron.d/learniq-site-check
