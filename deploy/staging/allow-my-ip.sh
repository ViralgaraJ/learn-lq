#!/usr/bin/env bash
# Control who can open LearnIQ staging (https://learniq.viralgaraj.com): everyone, or only listed
# IPs (the rest get a 403 from Caddy). The list is the ALLOWED_IPS parameter in Parameter Store,
# and every change is applied on the server straight away.
#   bash allow-my-ip.sh                      -> allow THIS computer's IP (replaces the old one with the same name)
#   bash allow-my-ip.sh 112.134.1.2 Kasun    -> allow a teammate's IP (replaces their old one)
#   bash allow-my-ip.sh --remove Kasun       -> remove a person
#   bash allow-my-ip.sh --list               -> show who is allowed
#   bash allow-my-ip.sh --everyone           -> open staging to all IPs (keeps the list)
#   bash allow-my-ip.sh --only-listed        -> back to listed IPs only
#   bash allow-my-ip.sh --import-sg          -> one-off: copy the old security-group allow-list
# A teammate finds their IP at https://checkip.amazonaws.com
# Needs AWS CLI signed in to Fresh Canvas (aws login). See README.md in this folder.
set -euo pipefail
export AWS_REGION=ap-southeast-2
PARAM=/learniq/staging/ALLOWED_IPS
SG=sg-034b4cbb679ce8620

current() {  # "me=1.2.3.4,Kasun=5.6.7.8", or nothing
  aws ssm get-parameter --name $PARAM --query Parameter.Value --output text 2>/dev/null || true
}
without() {  # the current list minus the person named $1
  { current | tr ',' '\n' | grep -v -x -e "$1=.*" -e "$1" -e '' || true; } | paste -sd, -
}
list() {
  if current | tr ',' '\n' | grep -qx everyone; then
    echo "Staging is open to EVERYONE. Listed IPs (used after --only-listed):"
  else
    echo "Staging allows only:"
  fi
  current | tr ',' '\n' | sed -n 's/^\(.*\)=\(.*\)$/  \2  \1/p'
}
save() {  # store the new list, then apply it on the server
  if [ -n "$1" ]; then
    aws ssm put-parameter --name $PARAM --type String --value "$1" --overwrite >/dev/null
  else
    aws ssm delete-parameter --name $PARAM 2>/dev/null || true
  fi
  [ "${2:-}" = no-apply ] && return
  ID=$(aws ec2 describe-instances --output text \
    --filters Name=tag:Name,Values=learniq-staging Name=instance-state-name,Values=running \
    --query 'Reservations[0].Instances[0].InstanceId')
  [ "$ID" != None ] || { echo "Staging server isn't running; the list applies on its next deploy."; return; }
  CMD=$(aws ssm send-command --instance-ids "$ID" --document-name AWS-RunShellScript \
    --comment "Apply staging allow-list" --parameters 'commands=["bash /opt/learniq/apply-allowlist.sh"]' \
    --query Command.CommandId --output text)
  S=Pending
  for _ in $(seq 1 30); do
    sleep 2
    S=$(aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" --query Status --output text 2>/dev/null || echo Pending)
    case "$S" in Pending|InProgress|Delayed) ;; *) break ;; esac
  done
  if [ "$S" = Success ]; then
    echo "Applied on the server."
  else
    echo "Applying on the server failed ($S):" >&2
    aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" --query StandardErrorContent --output text >&2 || true
    exit 1
  fi
}

case "${1:-}" in
  --list) list; exit 0 ;;
  --everyone)
    REST=$(without everyone); save "everyone${REST:+,$REST}"; list; exit 0 ;;
  --only-listed)
    save "$(without everyone)"; list; exit 0 ;;
  --remove)
    NAME=${2:?name required}
    save "$(without "$NAME")"; list; exit 0 ;;
  --import-sg)
    # Old setup: one port-80 rule per person, described "<name> <date>". Applied on the next deploy.
    LIST=$(aws ec2 describe-security-group-rules --filters Name=group-id,Values=$SG --output text \
      --query 'SecurityGroupRules[?!IsEgress && FromPort==`80` && CidrIpv4!=null && CidrIpv4!=`0.0.0.0/0`].[Description, CidrIpv4]' \
      | awk -F'\t' '{ split($1, d, " "); sub("/32$", "", $2); if (d[1] ~ /^[A-Za-z0-9_-]+$/ && d[1] != "None" && $2 ~ /^[0-9]+(\.[0-9]+){3}$/) print d[1] "=" $2 }' \
      | paste -sd, -)
    [ -n "$LIST" ] || { echo "No per-person rules found on port 80 of $SG."; exit 1; }
    save "$LIST" no-apply; list; exit 0 ;;
  "") NAME=${NAME:-me}
      IP=$(curl -4 -fsS --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]') ;;
  *)  IP=$1; NAME=${2:?"give a name, e.g.: bash allow-my-ip.sh $1 Kasun"} ;;
esac

[[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "Not an IPv4 address: $IP"; exit 1; }
[[ "$NAME" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "Name must be letters/numbers only"; exit 1; }

REST=$(without "$NAME")
save "${REST:+$REST,}$NAME=$IP"
list
