# LMS Backend (Spring Boot + JPA + PostgreSQL)

Enterprise-layered REST backend for the LMS frontend. Implements **all** API areas
except video and notifications (deferred): auth, courses, presenters, quizzes,
schedules, progress, departments, employees, and analytics.

- **Stack:** Spring Boot 4.1 (Java 21), Spring Web / Security / Data JPA / Validation,
  PostgreSQL, Flyway, JWT (jjwt), Lombok.
- **Architecture:** `controller → service → repository → domain (JPA entities)`,
  request/response **DTOs** (records), a global `@RestControllerAdvice` error handler,
  stateless JWT security with method-level `@PreAuthorize`.
- **Contract:** matches [`docs/backend/openapi.yaml`](../../lms-frontend-clean/docs/backend/openapi.yaml)
  and the frontend service layer (`courseSlug` + `sectionId` keys, etc.).

## Run it

Requires a PostgreSQL database. Quick start with Docker:

```bash
docker run -d --name lms-pg -e POSTGRES_DB=lms -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:15-alpine

# from backend/lms
./mvnw spring-boot:run
# or: ./mvnw clean package && java -jar target/lms-0.0.1-SNAPSHOT.jar
```

Flyway creates the schema (`db/migration/V1__init.sql`) on startup, then a
`DataSeeder` populates demo data **when the database is empty** (7 courses,
9 presenters, 2 quizzes, 12 users, progress).

### Configuration (env vars, see `application.yml`)

| Var | Default | Notes |
|---|---|---|
| `DB_URL` | `jdbc:postgresql://localhost:5432/lms` | |
| `DB_USERNAME` / `DB_PASSWORD` | `postgres` / `postgres` | |
| `SERVER_PORT` | `8080` | |
| `JWT_SECRET` | dev placeholder | **override in prod** (≥ 32 bytes) |
| `JWT_ACCESS_TTL` / `JWT_REFRESH_TTL` | `3600` / `2592000` | seconds |
| `CORS_ORIGINS` | `http://localhost:3000` | comma-separated |
| `SEED_ENABLED` | `true` | set `false` to skip demo seeding |

### Seeded login credentials (password is `password` for all)

| Role | Email |
|---|---|
| ADMIN | `admin@company.com` |
| HR | `hr@company.com` |
| EMPLOYEE | `sarah.johnson@company.com` (+ 9 more `*.*@company.com`) |

## Auth

The backend is the identity source of truth and issues its own JWTs.

```bash
# Login → { user, accessToken, refreshToken, expiresIn }
curl -X POST localhost:8080/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@company.com","password":"password"}'

# Call a protected endpoint
curl localhost:8080/employees -H "Authorization: Bearer <accessToken>"
```

- `POST /auth/login`, `/auth/refresh` (rotating), `/auth/logout`
- `POST /auth/oauth-callback`, `GET /auth/me?email=` (NextAuth delegation; unknown emails → 403)
- `POST /auth/invite/accept`, `/auth/password/reset-request`, `/auth/password/reset`

**Authorization:** `ADMIN` = course/quiz/department writes; `HR` = schedules,
employee roster, analytics; `EMPLOYEE` = own progress only. `GET /courses` and
`GET /presenters` are public; everything else requires a bearer token.

## Endpoints (high level)

| Area | Base | Notes |
|---|---|---|
| Auth | `/auth/**` | login, refresh, oauth-callback, me, invite, password reset |
| Courses | `/courses` | list/get public; create/update `ADMIN` |
| Presenters | `/presenters` | read-only |
| Quizzes | `/quizzes` | filter by `courseSlug`+`sectionId`; option `correct` stripped for employees; writes `ADMIN` |
| Schedules | `/schedules` | per-employee program start date; writes `HR` |
| Progress | `/progress/{userId}/{courseSlug}` | `+/video`, `+/attempt`; sequential gate + server-side grading |
| Departments | `/departments` | list (auth); create/delete `ADMIN` |
| Employees | `/employees` | roster; create `HR` |
| Analytics | `/analytics/**` | 8 aggregations + KPIs (`HR`/`ADMIN`) |

## Notable design points

- **Drip schedule** (`DripCalculator`) and per-employee progress
  (`ProgressCalculationService`) are faithful ports of the frontend logic
  (`effectiveStart = programStart + (phase-1)*7`; window unlock/deadline math).
- **Sequential gating** is enforced server-side in `markVideoComplete`
  (unlocked + previous lesson done).
- **Quiz grading** is authoritative server-side: when raw `answers` are submitted
  they are re-graded against stored correct options; client `scorePct`/`passed`
  are advisory fallback only.
- **Flyway owns the schema**; Hibernate `ddl-auto: none`. Enum-like columns are
  `varchar + CHECK` for JPA friendliness.

## Tests

`./mvnw test` runs pure unit tests (`DripCalculatorTests`, no DB). Full-context
integration tests should use Testcontainers (not included yet).

## Not implemented yet (by request)

Video delivery (`/videos/**`) and notifications (`/notifications/**`, email drip).
The schema and OpenAPI spec in `docs/backend/` document these for later.
