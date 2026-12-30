#!/usr/bin/env bash
# Checks the site for a few minutes right after a load test and fails if it went down. The
# server can crash once the test is already over, and k6 can't see that.
# A check is good when the login page (frontend) and the public status (backend) both answer.
# One bad check is only a warning: at the limit a single request may time out. Two in a row,
# or a bad last one, means the site was down.
#   bash loadtest/watch-site.sh <site URL> [seconds to watch, default 180]
set -uo pipefail
site=${1%/}
watch=${2:-180}
bad=0; row=0; longest=0; checks=0
get() { curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "$1" 2>/dev/null; }

end=$(( $(date +%s) + watch ))
while [ "$(date +%s)" -lt "$end" ]; do
  page=$(get "$site/auth/login")
  api=$(get "$site/api/backend/public/status")
  checks=$((checks + 1))
  if [ "$page" = 200 ] && [ "$api" = 200 ]; then
    row=0; result=ok
  else
    bad=$((bad + 1)); row=$((row + 1)); result=DOWN
    [ "$row" -le "$longest" ] || longest=$row
  fi
  echo "$(date -u +%T) $result login=$page status=$api"
  sleep 5
done

echo "$checks checks, $bad failed, $longest in a row at most"
if [ "$row" -gt 0 ]; then
  echo "::error::The site is not answering after the load test ($bad of $checks checks failed). Check it now."
  exit 1
elif [ "$longest" -ge 2 ]; then
  echo "::error::The site went down after the load test and came back ($bad of $checks checks failed). See host.txt for what ran out."
  exit 1
elif [ "$bad" -gt 0 ]; then
  echo "::warning::$bad of $checks checks failed after the load test, never two in a row."
fi
[ "$checks" -gt 0 ]
