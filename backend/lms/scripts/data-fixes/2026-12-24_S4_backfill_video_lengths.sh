#!/usr/bin/env bash
# S4: fill in video_assets.duration_seconds for ready videos that have none (or 0, which
# the transcoder stores when ffprobe fails). Lesson and series lengths are now shown from
# that column, so these lessons show no length until it is filled.
#
# The length is read from each video's HLS playlist in the bucket (the sum of its
# #EXTINF segment durations), so the source video isn't needed.
#
# This script only READS: it prints the SQL to apply, for review. It never writes to
# the database or the bucket.
#
# Usage:
#   DATABASE_URL=postgres://user@host:5432/lms \
#   S3_BUCKET=lms-videos AWS_ENDPOINT_URL=https://minio.example:9000 \
#   ./2026-12-24_S4_backfill_video_lengths.sh > s4-lengths.sql
#   # review s4-lengths.sql, then run it with psql yourself.
#
# Needs: psql, aws CLI (works with MinIO via AWS_ENDPOINT_URL), awk.
set -euo pipefail

: "${DATABASE_URL:?set DATABASE_URL (use a read-only role)}"
: "${S3_BUCKET:?set S3_BUCKET}"

echo "-- S4 video length backfill, generated $(date -u +%Y-%m-%dT%H:%M:%SZ). Review before running."
echo "BEGIN;"

psql "$DATABASE_URL" -At -F $'\t' -c "
  SELECT va.id, va.hls_manifest_key, c.slug, s.position
  FROM video_assets va
  JOIN sections s ON s.id = va.section_id
  JOIN courses c ON c.id = s.course_id
  WHERE va.status = 'READY' AND va.hls_manifest_key IS NOT NULL
    AND (va.duration_seconds IS NULL OR va.duration_seconds = 0)
  ORDER BY c.phase, s.position" |
while IFS=$'\t' read -r id key slug position; do
  seconds=$(aws s3 cp "s3://${S3_BUCKET}/${key}" - 2>/dev/null |
    awk -F'[:,]' '/^#EXTINF:/ { t += $2 } END { if (t > 0) printf "%.2f", t }') || true
  if [[ -n "${seconds}" ]]; then
    echo "UPDATE video_assets SET duration_seconds = ${seconds}, updated_at = now() WHERE id = '${id}' AND (duration_seconds IS NULL OR duration_seconds = 0); -- ${slug} lesson ${position}"
  else
    echo "-- could not read a length for ${slug} lesson ${position} (asset ${id}, ${key})"
  fi
done

echo "-- Check: ready videos still without a length"
echo "SELECT c.slug, s.position, va.id FROM video_assets va JOIN sections s ON s.id = va.section_id JOIN courses c ON c.id = s.course_id WHERE va.status = 'READY' AND (va.duration_seconds IS NULL OR va.duration_seconds = 0);"
echo "-- COMMIT;  -- or ROLLBACK;"
