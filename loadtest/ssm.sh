#!/usr/bin/env bash
# Runs shell commands on the host in $INSTANCE_ID through SSM Run Command, waits for them,
# prints their output and fails if they failed. Used by the "Load test" workflow.
#   bash loadtest/ssm.sh "<comment>" "<command>" ["<command>" ...]
set -euo pipefail
comment=$1; shift
params=$(jq -n --args '{executionTimeout: ["900"], commands: $ARGS.positional}' "$@")
cmd=$(aws ssm send-command --instance-ids "$INSTANCE_ID" --document-name AWS-RunShellScript \
  --comment "$comment" --parameters "$params" --query Command.CommandId --output text)
status=Pending
for _ in $(seq 1 180); do
  sleep 5
  status=$(aws ssm get-command-invocation --command-id "$cmd" --instance-id "$INSTANCE_ID" \
    --query Status --output text 2>/dev/null || echo Pending)
  case "$status" in Pending|InProgress|Delayed) ;; *) break ;; esac
done
aws ssm get-command-invocation --command-id "$cmd" --instance-id "$INSTANCE_ID" \
  --query '[StandardOutputContent,StandardErrorContent]' --output text
[ "$status" = Success ] || { echo "::error::$comment: $status"; exit 1; }
