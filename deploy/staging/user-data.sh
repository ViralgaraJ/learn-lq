#!/usr/bin/env bash
# First-boot setup for the staging EC2 host (Amazon Linux 2023): Docker + Compose,
# 2 GB swap (t3.small has 2 GB RAM for Postgres, Java, Next.js and ffmpeg), and a
# nightly database backup to the ops bucket. Deploys are done later via SSM.
set -euxo pipefail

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
cat > /etc/cron.d/learniq-db-backup <<'CRON'
# Nightly Postgres dump to S3 (kept 14 days by the bucket lifecycle rule).
30 19 * * * root cd /opt/learniq && OPS=$(grep '^OPS_BUCKET=' .env | cut -d= -f2) && docker compose exec -T db pg_dump -U lms lms | gzip | aws s3 cp - "s3://$OPS/backups/lms-$(date -u +\%Y\%m\%d).sql.gz" --region ap-southeast-2
CRON
