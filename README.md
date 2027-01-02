# Homebase

Next.js and TypeScript web app backed by Supabase. See the [Homebase roadmap](docs/homebase-plan.md).

## Local development

Use Node 22.13 or newer in the Node 22 line. The app and its lockfile live in `web/`.

```sh
nvm use
cd web
npm ci
```

Create `web/.env.local` with the URL and public client key from an isolated Supabase project. Never put an administrative or service-role key in the web client.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

Run `npm run dev` and open http://localhost:3000. Sign in with email and password. The profile contact email is independent of the authentication email.

## Verification

- `npm test` runs disposable PostgreSQL and browser-cache tests with synthetic records. No external database is contacted.
- `npm run check` runs lint, TypeScript, tests and the production build. The build uses bundled Inter fonts and requires both public environment variables.
- `npm audit` checks installed packages against the npm advisory database.
- [GitHub Actions](.github/workflows/check.yml) uses placeholder settings and no deployment credentials.

## Database setup and upgrades

**Existing database** — Follow the [staging and release checklist](docs/phase-1-release.md). The hosted project has migrations 012–014 recorded as one combined upgrade. Do not replay them. Never replay all the historical files against an existing project.

**Empty isolated Supabase project** — Keep the project private until setup is complete. Run [bootstrap.sql](web/supabase/bootstrap.sql) once for the original profile, task and goal tables. Then apply [migrations](web/supabase/migrations/) 001–005 and 007–015 in numeric order. Skip 000, a historical bundle, and 006, an optional legacy import. Migration 003 creates an obsolete public lookup that 011 removes. Do not add users or expose the project until all migrations succeed.

## Routes

Public pages are `/`, `/login` and `/signup`. Authenticated pages are `/app`, `/todo`, `/calendar`, `/finances`, `/health`, `/career`, `/ideas`, `/goals`, `/games` and Settings at `/profile`.

Use Cmd/Ctrl + K to switch sections or add a task or idea. Customize controls the dashboard and navigation. Section visibility, dock pins, sidebar collapse, surface style and AI opt-in are saved locally per account until logout or cache expiry. The daily briefing works without AI. With consent and an available browser model, the model can prioritize two verified highlights from three or more candidates. It receives count and schedule summaries on device. It never receives task or event titles.

For a local demo with synthetic data, run these commands from `web/` in separate terminals. Log in at http://127.0.0.1:38472/login with `sample@example.test` and a fictional password. Stop both processes after testing.

```sh
HOMEBASE_SHOWCASE=1 node tests/fixtures/local-auth.mjs
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:38471 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture npm run dev -- --hostname 127.0.0.1 --port 38472
```


## Session and caching rules

The web server routes Auth and allowlisted PostgREST requests through [the session API](web/pages/api/session.ts). Serve over HTTPS in production. Never add a service-role key. The browser gets HttpOnly, Secure, SameSite=Lax cookies. The access cookie lasts at most 900 seconds and the refresh cookie has a 21-day browser window. Check the issuer settings separately. For confirmation-enabled signup, configure the Supabase confirmation template to display `{{ .Token }}` and test the email code flow before release.

Existing pages are route-split. TanStack Query persists only owner-scoped tasks, appearance, ideas, goals and daily games using IndexedDB with seven-day freshness and 30-day expiry. Health, finance, profile, calendar, briefing and career data stay in memory. On logout and expiry, discard application caches and remove legacy storage. Use the same query rules when implementing the future Expo client, with Keychain or Keystore for mobile authentication.
