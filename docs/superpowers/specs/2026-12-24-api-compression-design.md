# API response compression (Caddy) — short design

**Why:** On 2026-12-24 the Next.js proxy (`/api/backend/[...path]`) stopped gzipping responses itself,
because Next 15.5.29+ strips `content-encoding` from route-handler responses (that broke the live site).
Since then API JSON (rosters, analytics) goes out uncompressed. Compression should come back, at the edge.

**Goal:** JSON, HTML, CSS, JS and text responses from spaizetrans.com / staging are compressed (zstd or gzip,
whichever the browser accepts).

**Non-goals / anti-goals:** Must not touch video: HLS segments, MP4 and any `Range` / `206` response pass
through as they are. No change to the app code.

**Approaches**
- **Caddy `encode` (picked):** one directive in the site block of `deploy/ec2/caddy/Caddyfile`. Caddy's
  default matcher only encodes text-like content types and skips responses that already have a
  `Content-Encoding`, so media is left alone. Same in staging and production.
- Re-enable gzip in the Next proxy without the header trick: not possible, Next strips the header.
- Cloudflare / CDN compression: depends on a CDN we don't have yet.

**Design:** In `{$SITE_DOMAIN} { ... }`, inside `handle @allowed`, add `encode zstd gzip` before
`reverse_proxy`. The localhost health-check block stays the same.

**Verification:** Run the Caddyfile locally (caddy:2.10-alpine, same as production) in front of a stub
upstream: JSON with `Accept-Encoding: gzip` comes back with `Content-Encoding: gzip` and parses after
decoding. A `video/mp2t` response and a `206` range response come back with no `Content-Encoding`.
`caddy validate` passes. It goes live through the normal path: main, then staging, then manual Deploy production.
