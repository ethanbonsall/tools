# Homebase

A personal productivity and life-tracking web application built with **Next.js (Pages Router)**, **TypeScript**, and **Supabase** (PostgreSQL + Auth + Storage + Edge Functions), paired with a Manifest V3 **Chrome extension** for job application review and autofill.

> **Status:** Active development. Core features work out of the box with a Homebase account; optional integrations (Gemini AI, Plaid bank sync, Gmail Apps Script sync, and the Chrome extension) unlock additional workflows.

---

## Features & routes

| Route | Auth | Purpose |
| --- | --- | --- |
| `/` | Public | Landing page |
| `/login`, `/signup`, `/reset-password` | Public | Email/password auth, OTP email confirmation, and password recovery |
| `/app` | Required | Dashboard with daily briefing, focus suggestions, spending chart, active job stages, goals, health streak, and daily games |
| `/todo` | Required | Weekly task board, undated backlog, drag-and-drop scheduling, and recurring tasks |
| `/calendar` | Required | Weekly calendar grid, recurring events, color tags, and focus-block suggestions |
| `/finances` | Required | Manual accounts, budgets, recurring bills, unified ledger, optional **Plaid** bank sync, and optional **Apple Card CSV** import |
| `/health` | Required | Daily meals (USDA FNDDS + branded foods lookup), workouts, sleep, mood, energy, weight tracking, trends, and calendar |
| `/career` | Required | Application pipeline, Experience Bank, job board discovery (Greenhouse/Lever/Ashby), résumé & cover letter PDF tailoring, analytics, and optional Gmail sync |
| `/ideas` | Required | Idea backlog with statuses, checklists, and drag-and-drop reordering |
| `/goals` | Required | Daily, weekly, and one-time goals (check-off, numeric, and savings) |
| `/games` | Required | Daily puzzle checklist |
| `/calibrate` | Public | Standalone interactive center-of-mass calibration tool |
| `/profile` | Required | Appearance, section visibility/dock, password change, **BYO encrypted API keys** (Gemini + Plaid), and suggestions |

First-visit guides (`PageGuide` / `SetupBanner`) persist per user in `public.users.dismissed_guides`, syncing dismissals across devices.

---

## Architecture & tech stack

- **Frontend:** Next.js `16.4.5` (Pages Router, Webpack), React `19.2`, TypeScript `5`, Tailwind CSS `3.4`, Framer Motion, Recharts, `@dnd-kit/*`, Lucide icons, Sonner, bundled Inter & EB Garamond fonts
- **Client state & caching:** TanStack Query v5 + per-account IndexedDB persistence (`idb-keyval`) limited to low-risk slices (`todos`, `appearance`, `ideas`, `goals`, `games`)
- **Server API:** Next.js API routes (`web/pages/api/*`), Zod v4 validation, `pdf-lib` + `pdfjs-dist` for PDF generation/parsing, Node `crypto` AES-256-GCM envelope encryption
- **Database & platform:** Supabase (PostgreSQL with Row Level Security, Auth, private Storage bucket `career-documents`, Edge Functions in `web/supabase/functions/`)
- **Integrations:** Gemini API, Plaid API, Google Apps Script (`web/public/jobs/*.gs`), Chrome MV3 extension (`web/extension/`, packaged at `web/public/jobs/homebase-review.zip`)
- **Observability:** `@vercel/analytics`
- **CI & verification:** GitHub Actions ([.github/workflows/check.yml](.github/workflows/check.yml)) running `npm ci`, `npm audit --omit=dev --audit-level=high`, ESLint, `tsc --noEmit`, unit/PGlite tests, and production build on Node `22`

---

## Production configuration

Deploy from `web/` (requires Node.js `>= 22.13.0`) over **HTTPS** with the following environment variables. Never expose server secrets with a `NEXT_PUBLIC_` prefix and never add a Supabase service-role key to the web app.

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Production Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Production Supabase public anon key (RLS enforces access) |
| `CREDENTIALS_KEY` | Optional | 64-char hex (32-byte) key for AES-256-GCM encryption of per-user BYO Gemini/Plaid credentials (`PLAID_TOKEN_KEY` is used as fallback) |
| `PLAID_ENV` | Optional | `production` (or `sandbox` in non-prod) for server-managed Plaid |
| `PLAID_CLIENT_ID` | Optional | Server-managed Plaid client ID |
| `PLAID_SECRET` | Optional | Server-managed Plaid secret |
| `PLAID_TOKEN_KEY` | Optional | 64-char hex key encrypting Plaid access tokens |
| `PLAID_REDIRECT_URI` | Optional | HTTPS OAuth redirect ending in `/finances` |
| `PLAID_ALLOWED_USER_IDS` | Optional | Comma-separated user UUIDs allowed to use server-managed Plaid |
| `GEMINI_API_KEY` | Optional | Server-managed Gemini API key |
| `GEMINI_MODEL` | Optional | Default model (e.g., `gemini-3.5-flash-lite`) |
| `GEMINI_RESUME_MODE` | Optional | `posting` (public job text only) or `profile` (full tailoring) |
| `GEMINI_ALLOWED_USER_IDS` | Optional | Comma-separated user UUIDs allowed to use server-managed Gemini |
| `GEMINI_PRIORITY_USER_ID` | Optional | One existing allowlisted Auth UUID. Enables the priority model with a single same-key Lite retry on HTTP 429. Both can incur charges. Leave unset for default routing. |

### Required Supabase Auth settings

- Configure the signup confirmation email template to display `{{ .Token }}` for the email OTP verification flow.
- Configure allowed redirect URLs to include `https://<your-domain>/reset-password`.
- Enable Auth rate limits and leaked-password protection in the Supabase Dashboard.
- Verify billing quotas and budget alerts in Google Cloud (Gemini) and Plaid before enabling server-managed keys.

---

## Database & migrations

- **Existing production database:** Do **not** replay historical migrations. Follow [docs/phase-1-release.md](docs/phase-1-release.md) and apply only new migrations under `web/supabase/migrations/` in order after verifying a fresh backup.
- **New production project:** Keep the project private until setup finishes. Run `web/supabase/bootstrap.sql` once, apply migrations `001`–`005` and `007`–`015` (skipping `000` and `006`), then apply all timestamped migrations in filename order through `20270102050000_user_dismissed_guides.sql`.
- **Private Storage:** Migration `20261218210000_career_transcripts.sql` creates the private `career-documents` bucket (`application/pdf`, 5 MB limit) with owner-only RLS.

---

## Optional integrations

- **BYO API keys (`/profile`):** Users outside `*_ALLOWED_USER_IDS` can save their own Gemini API key and Plaid production credentials, encrypted server-side per `(user_id, provider)`.
- **Chrome extension (`v1.10.6`):** Available at `/jobs/homebase-review.zip` for application autofill, PDF attachment, and job capture. Load unpacked via `chrome://extensions` with Developer mode enabled. Update `web/extension/manifest.json` if deploying to a custom domain.
- **Gmail sync (`web/public/jobs/*.gs`):** Optional Google Apps Script integration for application status tracking and follow-up drafts.

---

## Security & session model

- **No service-role key** in the web app. [web/pages/api/session.ts](web/pages/api/session.ts) proxies Auth and allowlisted PostgREST tables with the signed-in user's JWT so PostgreSQL RLS enforces tenant isolation.
- **Session cookies:** `__Host-hb-access` (`HttpOnly`, `Secure`, `SameSite=Lax`, max 900s), `__Host-hb-refresh` (21-day window), and `__Host-hb-window`. Requires HTTPS in production.
- **CSRF protection:** Authenticated API routes require `POST`, matching `Origin` vs `Host`, `x-homebase: 1`, and `Content-Type: application/json`.
- **Credential encryption:** User API keys and Plaid tokens are stored only as AES-256-GCM authenticated ciphertext bound to the owning user ID.
- **Cache isolation:** Finance, health, profile, calendar, briefing, and career data stay in memory only; IndexedDB caches for low-risk slices are owner-scoped and wiped on logout or session expiry.

---

## Operations & recovery

- **CI:** Every push and pull request runs dependency audit (`--omit=dev --audit-level=high`), lint (`--max-warnings=0`), TypeScript typecheck, unit/database tests, and a production build via [.github/workflows/check.yml](.github/workflows/check.yml).
- **Backups:** See [docs/recovery.md](docs/recovery.md) for encrypted snapshot and restore rehearsal procedures (`ops/recovery/`). Off-site encrypted backups and Supabase PITR should be configured prior to broad production rollout.
- **Additional docs:**
  - [docs/homebase-plan.md](docs/homebase-plan.md) — Roadmap & design notes
  - [docs/phase-1-release.md](docs/phase-1-release.md) — Release checklist
  - [docs/plaid.md](docs/plaid.md) — Plaid production notes
  - [docs/career-roadmap.md](docs/career-roadmap.md) — Career roadmap

---

## License & legal

Private repository (`"private": true` in `web/package.json`). No `LICENSE`, privacy policy, terms of service, or self-service account-deletion workflow is currently published.

### API rate limits

Set both server-only variables `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in each deployment environment. Redeploy after changes. Without both settings present (both unset), counters are local to each process. A partial configuration is treated as an outage. Keep preview and production secrets separate.

`web/lib/rateLimit.mjs` defines per-minute client and subject limits. Client addresses come from the Vercel-managed header on Vercel and the socket elsewhere. The server checks signed-in IDs after identity verification. Login requests also use normalized email. Redis receives only scoped, keyed digests. Requests over quota return 429 with Retry-After. A Redis error or timeout returns 503 for sensitive or expensive operations. Data, food, session checks and logout use bounded local counters during outages. Health checks are exempt. Direct Supabase calls and Edge Functions require independent controls. These limits count Homebase requests, not AI tokens or charges.

Extension budgets per verified user per minute are independent. Routine autofill and saved answers allow 120 requests, AI answer batches 40, résumé retrieval or local PDF rendering 60, AI résumé tailoring 15, cover letters 15 and marking applied 60. Draft requests count toward routine traffic and only consume the AI budget when answers are missing. Manual discovery stays at two.

### Turnstile

Keep Supabase Auth CAPTCHA enabled with the same Turnstile widget restricted to tools.ethanbonsall.com. Supabase validates signup, recovery requests and password grants, including password changes and deletion. Homebase validates confirmation and reset completion with TURNSTILE_SECRET_KEY. Each proof is single-use. For local development use an isolated Supabase instance with test keys or local CAPTCHA disabled. The localhost test widget cannot authenticate against the production CAPTCHA secret.
