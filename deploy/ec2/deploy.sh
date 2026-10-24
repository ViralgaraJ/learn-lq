#!/usr/bin/env bash
# Runs ON a LearnIQ EC2 host (via SSM Run Command from the "Deploy staging" or
# "Deploy production" workflow). Usage: IMAGE_TAG=<commit sha> bash /opt/learniq/deploy.sh
set -euo pipefail
cd /opt/learniq
# staging or production, written by user-data.sh at first boot (older hosts: staging).
ENVN=$(cat environment 2>/dev/null || echo staging)

REGION=ap-south-1
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
ECR_REGISTRY="$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"
: "${IMAGE_TAG:?IMAGE_TAG is required}"

# Secrets and settings live in Parameter Store under /learniq/<environment>/.
umask 077
{
  echo "ECR_REGISTRY=$ECR_REGISTRY"
  echo "IMAGE_TAG=$IMAGE_TAG"
  aws ssm get-parameters-by-path --region "$REGION" --path "/learniq/$ENVN/" --with-decryption \
    --query 'Parameters[].[Name,Value]' --output text \
    | awk -F'\t' '{ sub(".*/", "", $1); print $1 "=" $2 }'
} > .env.new
# Caddy serves the host name in PUBLIC_URL, which must be https://<domain>.
PUBLIC_URL=$(grep '^PUBLIC_URL=' .env.new | cut -d= -f2-)
[[ "$PUBLIC_URL" =~ ^https://([a-z0-9.-]+)/?$ ]] \
  || { echo "PUBLIC_URL must look like https://learniq.example.com, got: $PUBLIC_URL" >&2; exit 1; }
echo "SITE_DOMAIN=${BASH_REMATCH[1]}" >> .env.new
mv .env.new .env

# Extra host names (REDIRECT_FROM, comma-separated, e.g. www.example.com) that
# Caddy also gets certificates for and redirects to the site.
mkdir -p caddy
: > caddy/redirects.caddy
for h in $(grep '^REDIRECT_FROM=' .env | cut -d= -f2- | tr ',' ' '); do
  [[ "$h" =~ ^[a-z0-9.-]+$ ]] || { echo "Bad host name in REDIRECT_FROM: $h" >&2; exit 1; }
  printf '%s {\n\tredir https://{$SITE_DOMAIN}{uri} permanent\n}\n' "$h" >> caddy/redirects.caddy
done

aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
docker compose pull --quiet
bash apply-allowlist.sh
docker compose up -d --remove-orphans
# Pick up a changed Caddyfile without restarting Caddy (a no-op when nothing changed).
# A Caddy that has just started may need a few seconds before it takes a reload.
for i in 1 2 3 4 5 6; do
  docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile && break
  [ "$i" = 6 ] && { echo "Caddy did not accept the Caddyfile" >&2; docker compose logs --tail 40 caddy; exit 1; }
  sleep 5
done

# Wait for the site to answer through the frontend (backend must be healthy first).
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null http://localhost/; then
    echo "Deployed $IMAGE_TAG"
    docker compose ps --format 'table {{.Service}}\t{{.Status}}'
    echo "$IMAGE_TAG" > deployed-tag
    docker image prune -af --filter "until=72h" >/dev/null || true
    exit 0
  fi
  sleep 5
done
echo "Site did not come up after deploying $IMAGE_TAG" >&2
docker compose ps
docker compose logs --tail 80 backend frontend caddy
exit 1
