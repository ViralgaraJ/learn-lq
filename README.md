# LearnIQ LMS

Corporate training & compliance platform, built multi-company from the ground
up: each company's users, departments, and schedules are tenant-scoped, while
the course catalog is shared globally across all companies.

## Stack

| Layer | Technology |
|---|---|
| Backend | Spring Boot 4.1 (Java 21), Spring Security/JPA, PostgreSQL, Flyway, JWT |
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind, NextAuth.js |
| Storage | MinIO (S3-compatible) for course videos |
| Local dev | Docker Compose |

See [`backend/lms/README.md`](backend/lms/README.md) and
[`lms-frontend-clean/README.md`](lms-frontend-clean/README.md) for
service-specific details.

## Multi-tenancy model

- **Companies** are the tenant boundary: users, departments, schedules,
  progress, and quiz attempts are scoped to a `company_id`.
- **Courses, sections, quizzes, videos, and presenters** are global — shared
  by every company.
- **Broadcasts** can be global (`company_id` is `NULL`) or scoped to one
  company.
- Roles: `ADMIN` is a platform super-admin with access across all companies;
  `HR`/`EMPLOYEE` are confined to their own company. This is enforced at the
  service layer via `SecurityUtils`, not just in the UI.

## Run locally

Requires Docker.

```bash
# create .env at the repo root (see lms-frontend-clean/.env.example for the
# OAuth/SMTP/AWS keys docker-compose.yml expects — most can stay blank locally)
docker compose up -d --build

or steps by steps,

docker compose ps                 # what containers run 
docker compose logs -f backend    # see backend logs 
docker compose down               # stop 
docker compose down -v            # stop and clear db data

```

This starts:

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:8081 |
| Postgres | localhost:5544 |
| MinIO console | http://localhost:9101 |

`SEED_ENABLED=true` seeds demo data on first boot, including a few sample
companies with their own users, so you can see tenant scoping working without
setting anything up by hand.

## Repo layout

```
backend/lms/          Spring Boot API
lms-frontend-clean/    Next.js frontend
docker/                Postgres init scripts, etc.
docker-compose.yml     Full local stack
```
