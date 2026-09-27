#!/usr/bin/env bash
# Runs ON the staging EC2 host (via SSM Run Command from the "Deploy staging"
# workflow). Usage: IMAGE_TAG=<commit sha> bash /opt/learniq/deploy.sh
set -euo pipefail
cd /opt/learniq

REGION=ap-southeast-2
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
ECR_REGISTRY="$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"
: "${IMAGE_TAG:?IMAGE_TAG is required}"

# Secrets and settings live in Parameter Store under /learniq/staging/.
umask 077
{
  echo "ECR_REGISTRY=$ECR_REGISTRY"
  echo "IMAGE_TAG=$IMAGE_TAG"
  aws ssm get-parameters-by-path --region "$REGION" --path /learniq/staging/ --with-decryption \
    --query 'Parameters[].[Name,Value]' --output text \
    | awk -F'\t' '{ sub(".*/", "", $1); print $1 "=" $2 }'
} > .env.new
mv .env.new .env

aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
docker compose pull --quiet
docker compose up -d --remove-orphans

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
docker compose logs --tail 80 backend frontend
exit 1
