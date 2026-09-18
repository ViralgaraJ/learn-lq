# LearnIQ – LMS Frontend

Corporate Training & Compliance Platform — **Next.js 14 Frontend**

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS + Custom Design System |
| Auth | NextAuth.js v4 (Google + Microsoft OAuth) |
| Forms | React Hook Form + Zod |
| Icons | Lucide React |
| Containerization | Docker + Docker Compose |
| Database (via API) | PostgreSQL (Spring Boot backend) |

---

## Quick Start

### 1. Clone & configure environment

```bash
cd lms-frontend
cp .env.example .env.local
```

Edit `.env.local` with your OAuth credentials (see **OAuth Setup** below).

### 2. Run with Docker

```bash
docker compose up --build
```

Services started:
| Service | URL |
|---|---|
| Next.js App | http://localhost:3000 |
| PostgreSQL | localhost:5432 |
| pgAdmin | http://localhost:5050 (admin@lms.com / admin123) |

### 3. Run locally (without Docker)

```bash
npm install
npm run dev
```

---

## OAuth Setup

### Google OAuth
1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
2. Create a new OAuth 2.0 Client ID (Web application)
3. Add authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
4. Copy Client ID and Secret to `.env.local`

### Microsoft OAuth
1. Go to [Azure Portal App Registrations](https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps)
2. Register a new application
3. Add redirect URI: `http://localhost:3000/api/auth/callback/azure-ad`
4. Create a client secret under **Certificates & secrets**
5. Copy Application (client) ID, secret, and Directory (tenant) ID to `.env.local`

---

## Project Structure

```
src/
├── app/                          # Next.js App Router
│   ├── api/auth/[...nextauth]/  # NextAuth route handler
│   ├── auth/
│   │   ├── login/               # Sign-in page
│   │   ├── error/               # Auth error page
│   │   └── not-registered/      # Unregistered user page
│   └── dashboard/
│       ├── layout.tsx           # Shared sidebar + topbar layout
│       ├── admin/               # Admin-only pages
│       │   ├── page.tsx         # Admin overview
│       │   └── users/           # User management
│       ├── hr/                  # HR-only pages
│       └── employee/            # Employee pages
├── components/
│   ├── auth/                    # LoginForm
│   ├── layout/                  # Sidebar, TopBar
│   ├── dashboard/
│   │   └── admin/               # Admin-specific components
│   ├── providers/               # SessionProvider
│   └── ui/                      # Shared UI (LMSLogo, Toaster…)
├── lib/
│   └── utils.ts                 # cn(), formatDate(), etc.
├── middleware.ts                 # Auth + role-based route protection
├── styles/
│   └── globals.css              # Global styles + design tokens
└── types/
    ├── index.ts                  # All LMS domain types
    └── next-auth.d.ts            # Session type augmentation
```

---

## Role-Based Access

| Role | Login Redirects To | Can Access |
|---|---|---|
| `ADMIN` | `/dashboard/admin` | Admin, companies, all users, all courses |
| `HR` | `/dashboard/hr` | HR dashboard, employee roster, enrollments, analytics |
| `EMPLOYEE` | `/dashboard/employee` | My courses, progress, certificates, notifications |

Unauthorized access to other role paths is automatically redirected by `middleware.ts`.

---

## Authentication Flow

```
1. User clicks "Continue with Google / Microsoft"
2. OAuth redirect → provider sign-in
3. NextAuth `signIn` callback → POST /api/auth/oauth-callback (Spring Boot)
   - If user not in DB → redirect to /auth/not-registered
   - If user found → JWT populated with role + companyId
4. JWT `session` callback → session.user.role, session.user.companyId
5. Middleware reads role → redirects to correct dashboard
```

> In development, if the Spring Boot backend is unreachable, sign-in is permitted
> and role is inferred from email heuristics (email containing "admin" → ADMIN, etc.).
> **Remove this fallback in production.**

---

## Design System

Fonts: **Syne** (headings) + **DM Sans** (body)
Primary: Indigo (`#6366f1`) | Accent: Emerald (`#10b981`)

Reusable CSS classes defined in `globals.css`:

```
btn-primary, btn-secondary, btn-ghost, btn-oauth
card, card-hover
input, input-error, label
badge, badge-admin, badge-hr, badge-employee
sidebar-item, sidebar-item-active
page-container, section-title, section-subtitle
```

---

## Database Schema

The PostgreSQL init script (`docker/postgres/init.sql`) creates all tables on first boot:

- `companies` — multi-tenant company support
- `users` — all roles (ADMIN, HR, EMPLOYEE) with OAuth provider info
- `courses`, `sections`, `videos` — hierarchical content structure
- `quizzes`, `questions`, `question_options` — assessment engine
- `enrollments`, `video_progress`, `quiz_attempts` — progress tracking
- `notifications` — all notification types

---

## What's Next (Planned Sprints)

- [ ] **Sprint 2**: Course creation & content management UI (Admin)
- [ ] **Sprint 3**: HR employee roster + enrollment management
- [ ] **Sprint 4**: Video player with playback controls + progress tracking
- [ ] **Sprint 5**: Quiz engine (take quiz, score, retry)
- [ ] **Sprint 6**: Notification system + email templates
- [ ] **Sprint 7**: Analytics dashboards (charts, completion rates)
- [ ] **Sprint 8**: Spring Boot backend integration (replace mock data)

---

## Environment Variables Reference

| Variable | Required | Description |
|---|---|---|
| `NEXTAUTH_URL` | ✅ | App URL (e.g. http://localhost:3000) |
| `NEXTAUTH_SECRET` | ✅ | Random secret (use `openssl rand -base64 32`) |
| `GOOGLE_CLIENT_ID` | ✅ | Google OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | ✅ | Google OAuth Client Secret |
| `MICROSOFT_CLIENT_ID` | ✅ | Azure AD Application ID |
| `MICROSOFT_CLIENT_SECRET` | ✅ | Azure AD Client Secret |
| `MICROSOFT_TENANT_ID` | ✓ | `common` or specific tenant |
| `NEXT_PUBLIC_API_URL` | ✅ | Spring Boot backend URL |
| `DATABASE_URL` | ✓ | PostgreSQL connection string |

---

Built by **ViralgaraJ (Pvt) Ltd** · ravindu@viralgaraj.com
