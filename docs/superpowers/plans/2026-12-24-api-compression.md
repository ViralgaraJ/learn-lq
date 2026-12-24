# API Response Compression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Caddy compresses text-like responses (JSON, HTML, JS, CSS) for the site and leaves video and range responses untouched.

**Architecture:** One `encode zstd gzip` directive in the allowed-traffic handler of the production/staging Caddyfile. Verified by running that exact Caddyfile in the same Caddy image in front of a stub upstream.

**Tech Stack:** Caddy 2.10 (`caddy:2.10-alpine`), Docker, curl, Node (stub upstream).

**Spec:** `docs/superpowers/specs/2026-12-24-api-compression-design.md`

## Global Constraints

- Caddy image `caddy:2.10-alpine`, the same as `deploy/ec2/docker-compose.yml`.
- Only `deploy/ec2/caddy/Caddyfile` changes. No app code changes.
- The localhost health-check block stays unchanged.

## Review Focus

- `206` range response for `video/mp2t`/`video/mp4`: no `Content-Encoding`, `Content-Range` intact. Seeking must keep working (verify script case 3).
- Upstream already sends `Content-Encoding`: must not be double-encoded (verify script case 4).
- Client without `Accept-Encoding`: gets plain bytes (verify script case 2).
- Server-sent/streamed JSON keeps flowing. Caddy encode streams, and nothing in the app uses SSE today, so this is out of scope.
- Non-allow-listed IP (staging): still gets the 403. The 403 handler is unchanged.

---

### Task 1: Add `encode` to the Caddyfile and verify locally

**Files:**
- Modify: `deploy/ec2/caddy/Caddyfile` (the `handle @allowed { ... }` block in `{$SITE_DOMAIN}`)
- Create (scratchpad, not committed): stub upstream `stub.js`, test Caddyfile wrapper, `verify.sh`

**Interfaces:** none (no other tasks).

- [ ] **Step 1: Write the verification script.** Stub upstream on :3000 serves: `/json` (application/json, 5 KB), `/seg.ts` (video/mp2t, honours `Range`, answers 206 + `Content-Range`), `/pre` (application/json with `Content-Encoding: gzip`, pre-gzipped body). Run Caddy (`caddy:2.10-alpine`, `--network host` is not available on macOS, so use a compose-free `docker run` with the stub reachable at `host.docker.internal:3000`) using the real Caddyfile with `SITE_DOMAIN=:8080` and an allowlist file that matches everyone. Assertions:
  1. `curl -H 'Accept-Encoding: gzip' /json`: header `Content-Encoding: gzip`, `gunzip | JSON.parse` succeeds
  2. `curl /json` with no Accept-Encoding: no `Content-Encoding`, body parses
  3. `curl -H 'Accept-Encoding: gzip' -H 'Range: bytes=0-99' /seg.ts`: status 206, no `Content-Encoding`, `Content-Range: bytes 0-99/...`
  4. `curl -H 'Accept-Encoding: gzip' /pre`: exactly one gzip layer (one `gunzip` gives JSON)
- [ ] **Step 2: Run it against the current Caddyfile.** Expected: case 1 FAILS (no Content-Encoding), cases 2–4 pass.
- [ ] **Step 3: Add `encode zstd gzip` as the first line inside `handle @allowed`, with a one-line comment on why (Next strips content-encoding from route handlers, so the edge compresses).**
- [ ] **Step 4: Run `caddy validate` (same image) and the verification script.** Expected: validate OK, all 4 cases pass.
- [ ] **Step 5: Commit** `deploy/ec2/caddy/Caddyfile` plus the spec and plan docs: `feat(caddy): compress text responses at the edge`.
- [ ] **Step 6: Ship.** Push main (staging auto-deploys). Check `curl -sI -H 'Accept-Encoding: gzip' https://staging.spaizetrans.com/auth/login` shows `content-encoding`. That works only if this machine's IP is on staging's allowlist; otherwise ask the user to check it. Production deploy only with the user's go-ahead.
