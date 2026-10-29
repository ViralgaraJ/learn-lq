#!/usr/bin/env bash
# Runs on the staging host during a load test (started by the "Load test" workflow through
# SSM). Every 15 seconds it writes one line: CPU split (us/sy/idle/wait/steal), load, free
# memory, swap in use, and each container's CPU and memory. It stops when /tmp/lt-stop
# appears or after 40 minutes. High "st" (steal) on a t3 means its CPU credits ran out.
set -u
LOG=/tmp/lt-stats.log
rm -f /tmp/lt-stop
: > "$LOG"
END=$(( $(date +%s) + 2400 ))
while [ ! -f /tmp/lt-stop ] && [ "$(date +%s)" -lt "$END" ]; do
  cpu=$(vmstat 1 2 | tail -1 | awk '{printf "us=%s sy=%s id=%s wa=%s st=%s", $13, $14, $15, $16, $17}')
  load=$(cut -d' ' -f1 /proc/loadavg)
  mem=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
  swap=$(free -m | awk '/Swap/ {print $3}')
  containers=$(docker stats --no-stream --format '{{.Name}}={{.CPUPerc}},{{.MemUsage}}' | sed 's/ \/ [^ ]*//' | tr '\n' ' ')
  echo "$(date -u +%T) $cpu load=$load mem_free=${mem}MB swap=${swap}MB | $containers" >> "$LOG"
  sleep 13
done
