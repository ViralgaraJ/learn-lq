# LMS API Contract (for the Spring Boot backend)

> **Full backend spec lives in [`docs/backend/`](./backend/):**
> [`openapi.yaml`](./backend/openapi.yaml) (authoritative OpenAPI 3.1),
> [`schema.sql`](./backend/schema.sql) (Postgres DDL), and
> [`README.md`](./backend/README.md) (auth / S3-HLS video / email-notification design).
> This file remains the quick reference for the endpoints the frontend already calls.

This is the wire contract the frontend already speaks via `src/lib/services/`.
Today those services use a localStorage adapter. Set
`NEXT_PUBLIC_USE_BACKEND=true` (with `NEXT_PUBLIC_API_URL` pointing at the
backend) to flip them to the HTTP adapter (`src/lib/services/http.ts`) with
**zero UI changes**. Implement these endpoints and the app is live against the
backend.

## Conventions
- Base URL: `NEXT_PUBLIC_API_URL` (e.g. `https://api.example.com`).
- All bodies are JSON. Dates are ISO-8601 (`yyyy-mm-dd` for `programStartDate`).
- Auth: send the authenticated user (NextAuth session cookie is forwarded with
  `credentials: 'include'`; a `Authorization: Bearer <jwt>` header can be added).
  Admin-only: quiz writes. HR-only: schedule writes. Employee: own progress.
- Responses may use a `{ "data": <payload>, "success": true }` envelope **or**
  return the payload directly — the client unwraps `data` when present.
- Errors: non-2xx with `{ "message": "..." }`. `204` for empty success.
- Identifiers: the frontend keys quizzes by **courseSlug + sectionId** (the
  lesson number within a course) — keep these fields on the resource even if the
  DB also has internal UUIDs.

---

## Quizzes  (`quizApi` → `src/lib/services/quizzes.ts`)

Resource:
```jsonc
{
  "id": "quiz-abc",
  "courseSlug": "self-awareness-foundation",
  "sectionId": 2,                 // lesson the quiz appears AFTER
  "title": "Growth Mindset Check",
  "passingScorePct": 67,          // pass if score% >= this
  "questions": [
    {
      "id": "q1",
      "text": "…",
      "type": "single | multi | truefalse",
      "options": [{ "id": "o1", "text": "…", "correct": true }]
    }
  ]
}
```

| Method | Endpoint | Body | Returns |
|---|---|---|---|
| `list()` | `GET /quizzes` | – | `Quiz[]` |
| `listForCourse(slug)` | `GET /quizzes?courseSlug={slug}` | – | `Quiz[]` |
| `getForSection(slug, id)` | `GET /quizzes?courseSlug={slug}&sectionId={id}` | – | `Quiz \| null` |
| `get(id)` | `GET /quizzes/{id}` | – | `Quiz \| null` |
| `create(input)` | `POST /quizzes` | `Quiz` w/o `id` | created `Quiz` |
| `update(id, input)` | `PUT /quizzes/{id}` | `Quiz` w/o `id` | updated `Quiz` |
| `remove(id)` | `DELETE /quizzes/{id}` | – | `204` |

**Correct-answer privacy:** for employee-facing reads you may strip `option.correct`
and grade server-side; the admin authoring views need the full object.

---

## Schedules  (`scheduleApi` → `src/lib/services/schedules.ts`)

One HR-set program start date per employee; lessons cascade on the drip schedule
from this date (`startDate + (phase-1)*7 days`, then `videosPerRelease` /
`releaseIntervalDays`).

Resource: `{ "employeeId": "emp-001", "programStartDate": "2026-03-01" }`

| Method | Endpoint | Body | Returns |
|---|---|---|---|
| `list()` | `GET /schedules` | – | `EmployeeSchedule[]` |
| `getForEmployee(id)` | `GET /schedules/{employeeId}` | – | `EmployeeSchedule \| null` |
| `setStartDate(id, date)` | `PUT /schedules/{employeeId}` | `{ "programStartDate": "yyyy-mm-dd" }` | `EmployeeSchedule` |

---

## Progress  (`progressApi` → `src/lib/services/progress.ts`)

Per-user, per-course overlay: which lesson videos are finished, which quizzes are
passed, and the attempt history.

Resource:
```jsonc
{
  "userId": "emp-001",
  "courseSlug": "self-awareness-foundation",
  "videoCompleted": { "1": true, "2": true },     // sectionId -> done
  "quizPassed": { "quiz-abc": true },              // quizId -> passed
  "attempts": {
    "quiz-abc": [
      { "quizId": "quiz-abc", "scorePct": 80, "passed": true, "at": "2026-06-21T10:00:00Z" }
    ]
  }
}
```

| Method | Endpoint | Body | Returns |
|---|---|---|---|
| `getForUserCourse(uid, slug)` | `GET /progress/{userId}/{courseSlug}` | – | `CourseUserProgress` (empty default if none) |
| `markVideoComplete(uid, slug, sectionId)` | `POST /progress/{userId}/{courseSlug}/video` | `{ "sectionId": 2 }` | updated `CourseUserProgress` |
| `submitAttempt(uid, slug, quizId, scorePct, passed)` | `POST /progress/{userId}/{courseSlug}/attempt` | `{ "quizId", "scorePct", "passed" }` | updated `CourseUserProgress` |

**Server-side enforcement (recommended):** re-grade the submitted answers against
the stored correct options rather than trusting client `scorePct`/`passed`, and
reject `markVideoComplete` / next-lesson access that skips the sequential gate.

---

## Departments  (`departmentApi` → `src/lib/services/departments.ts`)

A managed list of department names (Admin creates them; HR picks from them when
adding employees).

| Method | Endpoint | Body | Returns |
|---|---|---|---|
| `list()` | `GET /departments` | – | `string[]` |
| `create(name)` | `POST /departments` | `{ "name": "Engineering" }` | full `string[]` |
| `remove(name)` | `DELETE /departments/{name}` | – | full `string[]` |

## Employees  (`employeeApi` → `src/lib/services/employees.ts`)

HR adds employees; everyone reads the roster. Shape = `EmployeeRecord`
(`id, fullName, email, department, joinedAt, completedByCourseSlug`).

| Method | Endpoint | Body | Returns |
|---|---|---|---|
| `list()` | `GET /employees` | – | `EmployeeRecord[]` |
| `get(id)` | `GET /employees/{id}` | – | `EmployeeRecord \| null` |
| `create(input)` | `POST /employees` | `{ fullName, email, department, joinedAt }` | created `EmployeeRecord` |

---

## Analytics (HR dashboard)

The HR analytics page currently computes charts 1–6 + KPIs **client-side** from
the employee/course rollups it already has. When the backend is live, expose
these read-only aggregate endpoints (HR-only) and the page swaps to fetching
them. Charts 7–8 are **simulated** in the UI until the backend provides them.

| Purpose | Endpoint | Returns |
|---|---|---|
| Org KPIs | `GET /analytics/org` | `{ totalEmployees, avgProgress, onPace, atRisk, completedAll, overdueSections }` |
| Avg completion by course | `GET /analytics/by-course` | `[{ slug, title, avg }]` |
| Enrollment funnel by course | `GET /analytics/funnel` | `[{ slug, title, completed, inProgress, notStarted }]` |
| Status split | `GET /analytics/status` | `[{ key, name, value }]` |
| Department performance | `GET /analytics/by-department` | `[{ department, avg, atRisk, headcount }]` |
| Progress distribution | `GET /analytics/distribution` | `[{ bucket, count }]` |
| Overdue by course | `GET /analytics/overdue` | `[{ slug, title, overdue }]` |
| **Completion velocity** (time-series) | `GET /analytics/velocity?weeks=8` | `[{ week, lessons }]` — *currently simulated* |
| **Quiz pass rates** (cross-user) | `GET /analytics/quiz-stats` | `[{ quiz, passRate, avgAttempts }]` — *currently simulated* |

All accept an optional `?department=<name>` filter. Shapes mirror the types in
`src/data/analytics.ts`.

---

## Videos (secure delivery) — *new in `openapi.yaml`*

Replaces the placeholder `section.youtubeId`. Videos live in **private S3**,
transcoded to **HLS**, served via **CloudFront signed cookies**. Full design in
[`backend/README.md`](./backend/README.md) — "not downloadable / no forward-seek".

| Purpose | Endpoint | Notes |
|---|---|---|
| Authorize playback + mint signed cookies | `GET /videos/{sectionId}/playback?courseSlug=` | runs the gating checks; returns HLS manifest URL + short-TTL CloudFront cookies + resume/furthest positions; `403` if locked |
| Playback heartbeat | `POST /videos/{sectionId}/progress?courseSlug=` | `{ positionSec, furthestPositionSec, watchedSec }` — server stores the **monotonic max** furthest position; completion derived at ≥95% (no fake-complete) |
| Begin upload (Admin) | `POST /videos` | `{ courseSlug, sectionId, contentType }` → presigned S3 PUT URL |

**No forward-seek / allow backward** is enforced in the player (snap `currentTime`
back when `target > furthestWatched`), anchored by the server-side furthest-watched
value. True "no download" is best-effort in HTML5; DRM (Widevine/PlayReady/FairPlay)
is the documented hardening option.

---

## Notifications

Three concerns:

- **Email triggers** — the backend emails **the related employee + all HRs** at
  three drip-driven points, computed from each employee's personalized schedule
  (`programStartDate + (phase-1)*7`, then `getSectionTiming`):
  **(1) video unlocked** (at `unlockAt`), **(2) 3 days before overdue**
  (`deadlineAt − 3d`, only if not done), **(3) overdue once** (`deadlineAt`, only
  if not done). A Spring `@Scheduled` job evaluates due triggers; an `INSERT` into
  `email_notification_log` keyed by `(recipient, employee, section, triggerType)`
  with a UNIQUE constraint is the idempotency lock that guarantees **once**. Each
  send also writes an in-app `Notification` (`GET /notifications`,
  `PUT /notifications/{id}/read`).
- **HR alerts feed** — derived from employee progress (at-risk, overdue,
  completions, milestones). Computed client-side today from the employee
  rollups; when the backend is live, expose `GET /notifications/alerts`
  (HR-only) returning `AlertNotification[]` (`{ id, type, title, body, hoursAgo }`,
  `type ∈ at-risk|overdue|completion|milestone|system`).
- **Admin broadcasts** — org-wide messages composed by admins. Backed by the
  notifications service (localStorage today). Shape = `Broadcast`
  (`{ id, title, message, audience, sentAt }`, `audience ∈ all|employees|hr|admins`).

| Method | Endpoint | Body | Returns |
|---|---|---|---|
| `listBroadcasts()` | `GET /notifications/broadcasts` | – | `Broadcast[]` (newest first) |
| `createBroadcast(input)` | `POST /notifications/broadcasts` | `{ title, message, audience }` | created `Broadcast` |

Shapes mirror the types in `src/data/notifications.ts`.

---

## Gating rule (implemented client-side; mirror server-side)
A lesson `N` is accessible only if it is drip-unlocked **and** lesson `N-1` is
"done". A lesson is "done" when its video is completed **and** its quiz (if any)
is passed. Quizzes are hidden until the lesson video is completed; unlimited
retries; the next lesson stays locked until the quiz is passed.
