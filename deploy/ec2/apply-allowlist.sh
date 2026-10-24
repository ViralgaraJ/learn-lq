#!/usr/bin/env bash
# Runs ON a LearnIQ EC2 host. Writes caddy/allowlist.caddy from the ALLOWED_IPS
# parameter in Parameter Store and reloads Caddy if it is running.
# ALLOWED_IPS looks like "me=112.134.1.2,Kasun=112.134.9.9", optionally with "everyone" in
# the list to let all IPs in (edit it with allow-my-ip.sh).
# Called by deploy.sh on every deploy, and by allow-my-ip.sh after a change.
set -euo pipefail
cd /opt/learniq
ENVN=$(cat environment 2>/dev/null || echo staging)

ALLOWED=$(aws ssm get-parameters-by-path --region ap-south-1 --path "/learniq/$ENVN/" \
  --query "Parameters[?Name=='/learniq/$ENVN/ALLOWED_IPS'].Value" --output text)
IPS=$(echo "$ALLOWED" | tr ',' '\n' | sed -n 's/^[A-Za-z0-9_-]*=\([0-9.]*\)$/\1\/32/p' | tr '\n' ' ')
# "everyone" in the list opens the site to all IPs (the named IPs are kept for later).
if echo "$ALLOWED" | tr ',' '\n' | grep -qx everyone; then IPS="0.0.0.0/0 ::/0"; fi
# An empty matcher is a Caddy error, so with nobody listed only the host itself is allowed.
mkdir -p caddy
echo "@allowed remote_ip ${IPS:-127.0.0.1/32}" > caddy/allowlist.caddy
echo "Allowed: ${IPS:-nobody}"

if [ -n "$(docker compose ps -q caddy 2>/dev/null)" ]; then
  docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
fi
