#!/usr/bin/env bash
# Control who can open LearnIQ staging (http://54.253.57.69). Port 80 only accepts listed IPs.
#   bash allow-my-ip.sh                      -> allow THIS computer's IP (replaces the old one with the same name)
#   bash allow-my-ip.sh 112.134.1.2 Kasun    -> allow a teammate's IP (replaces their old one)
#   bash allow-my-ip.sh --remove Kasun       -> remove a person
#   bash allow-my-ip.sh --list               -> show who is allowed
# A teammate finds their IP at https://checkip.amazonaws.com
# Needs AWS CLI signed in to Fresh Canvas (aws login). See README.md in this folder.
set -euo pipefail
SG=sg-034b4cbb679ce8620
export AWS_REGION=ap-southeast-2

rules_for() {  # rule IDs on port 80 whose description starts with "$1 "
  aws ec2 describe-security-group-rules --filters Name=group-id,Values=$SG --output text \
    --query "SecurityGroupRules[?!IsEgress && FromPort==\`80\` && starts_with(Description || '', '$1 ')].SecurityGroupRuleId"
}
list() {
  echo "Staging port 80 allows:"
  aws ec2 describe-security-group-rules --filters Name=group-id,Values=$SG --output text \
    --query 'SecurityGroupRules[?!IsEgress && FromPort==`80`].[CidrIpv4 || CidrIpv6, Description]'
}

case "${1:-}" in
  --list) list; exit 0 ;;
  --remove)
    NAME=${2:?name required}; R=$(rules_for "$NAME")
    [ -n "$R" ] && aws ec2 revoke-security-group-ingress --group-id $SG --security-group-rule-ids $R >/dev/null
    list; exit 0 ;;
  "") NAME=${NAME:-me}
      IP=$(curl -4 -fsS --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]') ;;
  *)  IP=$1; NAME=${2:?"give a name, e.g.: bash allow-my-ip.sh $1 Kasun"} ;;
esac

[[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "Not an IPv4 address: $IP"; exit 1; }
[[ "$NAME" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "Name must be letters/numbers only"; exit 1; }

# Replace this person's previous IP (and remove any leftover rule without a name, e.g. open-to-all).
OLD="$(rules_for "$NAME") $(aws ec2 describe-security-group-rules --filters Name=group-id,Values=$SG --output text \
  --query "SecurityGroupRules[?!IsEgress && FromPort==\`80\` && (Description==null || starts_with(Description, 'allowed ') || CidrIpv4=='0.0.0.0/0' || CidrIpv6=='::/0')].SecurityGroupRuleId")"
OLD=$(echo $OLD)
[ -n "$OLD" ] && aws ec2 revoke-security-group-ingress --group-id $SG --security-group-rule-ids $OLD >/dev/null

aws ec2 authorize-security-group-ingress --group-id $SG \
  --ip-permissions "IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=$IP/32,Description=\"$NAME $(date +%F)\"}]" >/dev/null
list
