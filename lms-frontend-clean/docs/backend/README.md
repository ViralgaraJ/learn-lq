# LMS Spring Boot Backend — Design

This folder is the **backend contract**: what the Spring Boot service must implement
so the existing Next.js frontend can flip `NEXT_PUBLIC_USE_BACKEND=true` and run live
against it with **zero UI changes**.

| File | What it is |
|---|---|
| [`openapi.yaml`](./openapi.yaml) | Authoritative HTTP API spec (OpenAPI 3.1). |
| [`schema.sql`](./schema.sql) | Postgres DDL — full schema, enums, indexes, constraints. |
| [`README.md`](./README.md) | This file — architecture decisions & the non-obvious mechanics. |
| [`../api-contract.md`](../api-contract.md) | The original wire contract the frontend already speaks (quick reference). |

The frontend's service layer (`src/lib/services/`) already speaks this contract through a
localStorage adapter; the HTTP adapter (`src/lib/services/http.ts`) hits these endpoints.
Resource shapes mirror the TypeScript types in `src/data/*` and `src/types/index.ts`.

---

## Stack

- **Spring Boot 3.x** (Java 21), Spring Web, Spring Security, Spring Data JPA, Flyway.
- **PostgreSQL 15+** (`gen_random_uuid()` from `pgcrypto`, `citext` for emails).
- **AWS S3** (private buckets) + **CloudFront** (signed cookies) + **MediaConvert** (HLS transcode) for video.
- **AWS SES** (or SMTP) + **Thymeleaf** templates for email.
- **Spring `@Scheduled`** jobs for the drip + email engine.

---

## Decision 1 — Auth: the backend is the source of truth, frontend NextAuth delegates

The frontend keeps NextAuth (JWT session strategy) for the browser session, but **the Spring
backend owns identity** and issues its own tokens. This matches the calls `src/lib/auth.ts`
already makes (`/auth/oauth-callback`, `/auth/me`).

- **Credentials login** — `POST /auth/login { email, password }` → `{ user, accessToken, refreshToken }`.
  Passwords are **BCrypt**-hashed (`users.password_hash`). The current dev-only `CredentialsProvider`
  ("Developer Bypass", ignores password) is replaced by a NextAuth Credentials provider that POSTs
  to `/auth/login` and stores the returned tokens in the NextAuth JWT.
- **OAuth (Google / Microsoft)** — NextAuth runs the OAuth dance, then `POST /auth/oauth-callback`
  registers/links the account. **Registered** users → `200 { user }`; **unknown** users → `403/404`
  → frontend redirects to `/auth/not-registered` (no self-signup; HR/Admin provision accounts).
  `GET /auth/me?email=` resolves the role/department for the NextAuth `jwt` callback.
- **Account provisioning** — HR/Admin create an employee (`POST /employees`) with status `PENDING`
  and no password. The backend emails an **invite link**; `POST /auth/invite/accept { token, password }`
  sets the password and flips status to `ACTIVE`. Password reset mirrors this
  (`/auth/password/reset-request`, `/auth/password/reset`).
- **Tokens** — short-lived access JWT (15–60 min) carrying `sub`, `role`, `companyId`, `department`;
  rotating refresh tokens persisted hashed in `refresh_tokens` (revocable). `POST /auth/refresh`,
  `POST /auth/logout`.
- **Authorization** — role-gated: Admin = quiz/course/department/presenter writes + broadcasts;
  HR = schedule writes, employee roster, analytics, alerts; Employee = own progress & playback.

## Decision 2 — Video: private S3 + HLS + CloudFront signed cookies

Requirement: **not downloadable at any cost · no forward-seek · backward-seek allowed.**

**Pipeline**

1. **Upload** — admin requests a presigned PUT (`POST /videos` → `{ uploadUrl, videoAssetId }`);
   the raw file lands in a **private source bucket** (no public ACL, blocked public access).
2. **Transcode** — an S3 event triggers **MediaConvert**, which outputs **HLS** (a master `.m3u8`
   + per-rendition playlists + short fMP4/TS **segments**) into a private **delivery bucket**.
   Because the asset is delivered as dozens of segments behind a manifest, there is **never a single
   downloadable MP4 URL**. Asset status walks `UPLOADING → PROCESSING → READY` (`video_assets.status`).
3. **Deliver** — a **CloudFront** distribution fronts the delivery bucket via **Origin Access Control**
   (the bucket is unreachable directly). Playback is authorized per request:
   `GET /videos/{sectionId}/playback` runs the **gating checks** (enrolled + drip-unlocked + previous
   lesson done) and, if allowed, mints **CloudFront signed cookies** (short TTL, e.g. 6h, scoped to that
   asset's path prefix) plus the manifest URL. The player fetches the manifest + segments with those cookies.

**"Not downloadable at any cost" — honest scope.** A browser must decode frames to display them, so
*absolute* prevention is impossible in plain HTML5. We layer the strongest practical defenses and
document DRM as the ceiling:

- Private buckets + CloudFront OAC → no direct object URLs.
- Short-TTL signed cookies (optionally IP/User-Agent bound) → links expire and can't be shared.
- HLS segmentation → no single-file grab; a scraper must reassemble the stream.
- Player deterrents: `controlsList="nodownload"`, disabled context menu, no `download` attr, blocked PiP.
- **DRM (optional hardening, recommended for "at any cost"):** AES-128 / SAMPLE-AES encrypted segments,
  or full **Widevine / PlayReady / FairPlay** via SPEKE + a license endpoint
  (`GET /videos/{sectionId}/drm-license`). `video_assets.drm_protected` flags assets delivered this way.
  This is the only way to make the bytes genuinely unusable outside an authorized player.

**No forward-seek / allow backward — enforced client-side, anchored server-side.** Segment fetches
are indistinguishable from seeks at the CDN, so seek policy is fundamentally a *player* concern,
made tamper-resistant by the server owning the "furthest watched" anchor:

- The player tracks `furthestWatchedSec`. On `seeking`, if `target > furthestWatchedSec + ε` it snaps
  `currentTime` back; `target ≤ furthestWatchedSec` (rewatch) is allowed. (This is the existing
  no-fast-forward player behavior.)
- A heartbeat `POST /videos/{sectionId}/progress { positionSec, furthestPositionSec, watchedSec }`
  persists the **monotonic max** in `video_progress.furthest_position_seconds`. The server only ever
  raises it, never trusts a lower/forward jump.
- **Completion is server-derived**, not client-asserted: a lesson video is "completed" when
  `furthest_position_seconds ≥ completion_threshold × duration` (default 95%). `markVideoComplete`
  validates against this, so a client can't fake completion by seeking to the end.

## Decision 3 — Email notifications: a scheduled drip engine with idempotent send-once

Emails go to **the related employee + all HRs** (same company) at three triggers:

| Trigger | Fires at | Condition |
|---|---|---|
| **Video unlocked** | lesson `unlockAt` | informational; sent regardless of completion |
| **3 days before overdue** | `deadlineAt − 3 days` | only if the lesson isn't done yet |
| **Overdue (once)** | `deadlineAt` | only if the lesson isn't done yet |

**Where the dates come from** — the drip math already in the frontend
(`src/data/courses.ts → getSectionTiming`), computed per employee:

```
effectiveStart = employee.programStartDate + (course.phase - 1) * 7 days
windowIdx      = floor(sectionIndex / videosPerRelease)          // sectionIndex is 0-based
unlockAt       = effectiveStart + windowIdx       * releaseIntervalDays
deadlineAt     = effectiveStart + (windowIdx + 1) * releaseIntervalDays
```

`programStartDate` is the HR-set date (`employee_schedules`) or the employee's `joined_at` fallback.

**The engine** — a Spring `@Scheduled` job (hourly is plenty; emails are day-grained):

1. For every active (employee, lesson) pair, compute `unlockAt` / `deadlineAt`.
2. For each trigger now due (`now ≥ triggerTime`) and not suppressed by completion, attempt an
   `INSERT` into `email_notification_log` keyed by
   **`(recipient_user_id, subject_employee_id, section_id, trigger_type)` — a UNIQUE constraint.**
   The insert is the lock: it succeeds once, conflicts forever after. This is what guarantees
   "**overdue once**" and de-dupes across job runs / restarts / multiple instances.
3. On successful insert, render the Thymeleaf template and send via SES; record `sent_at` /
   `provider_message_id`, or `status = FAILED` + `error` for retry.
4. Also write an in-app `notifications` row (type `VIDEO_UNLOCK` / `DEADLINE_WARNING` / `OVERDUE`)
   for the employee so the bell feed reflects it.

The HR **alerts feed** (`GET /notifications/alerts`) and admin **broadcasts**
(`GET/POST /notifications/broadcasts`) are unchanged from the existing contract.

---

## Mapping to existing frontend wire shapes

- Quizzes/progress are keyed by **`courseSlug` + `sectionId`** (the 1-based lesson number =
  `sections.position`); the DB also has UUIDs but the API keeps these natural keys (see `api-contract.md`).
- `question.type` uses the wire values **`single | multi | truefalse`** (as in `src/data/quizzes.ts`),
  not the `MULTIPLE_CHOICE` enum names in `src/types/index.ts` — the contract wins.
- The old `section.youtubeId` placeholder is replaced by a `video_assets` row per section.
- `EmployeeRecord.completedByCourseSlug` is **derived** server-side from `video_progress`
  (count of consecutive completed sections), not stored as a column.
- Analytics endpoints are pure aggregations of progress data (shapes mirror `src/data/analytics.ts`);
  velocity + quiz-stats are real here (the frontend simulates them until this backend is live).
