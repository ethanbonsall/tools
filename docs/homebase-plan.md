# Homebase | Product and engineering plan

**Working name · Proposed roadmap · December 2026**

Homebase should answer three questions in under a minute. What changed since I last checked? What needs my attention? When can I do it?

Start with the existing website at tools.ethanbonsall.com and a private pilot. Preserve current accounts, records, links and workflows. Design for multiple independent users from day one. Treat iPhone as the first native target and test Android compatibility early. Revisit branding before public launch.

## What the first release should feel like

Imagine opening Home on Tuesday morning. A brief says “Your project outline is due tomorrow. You have 45 minutes free at 2 today.” Tap **Find time** to see that opening on the calendar, the task it came from and the calendars checked. Accept to reserve time, pick another slot or dismiss. Completing the task updates Home, Tasks and its linked goal. A reserved block alone never marks work complete.

- **Home** has one concise briefing, a chronological Today view, a short list of changes since the last visit and one quick-add control. Keep overdue work visible. Show the last successful refresh for delayed sources. Show “Connect a calendar” or “No schedule data” when availability is unknown.
- **Desktop** uses a left rail for enabled sections, a central agenda and a narrower column for changes and suggestions. Selecting a task opens a detail panel without losing the day. Use consistent type, restrained color and clear dates. Use charts only when they answer a question.
- **Phone** puts the next commitment and quick add within easy reach. Start with Home, two pinned sections and More. Use a single scrolling agenda and full-screen editing. Provide buttons for every drag action, keyboard access, visible focus and text labels for status.
- **Customize** lets users enable sections, pin favorites, reorder cards and hide amounts or health metrics. Sync choices across devices. Hiding a card only changes presentation. Disabling a section also stops its feeds, suggestions and background work while preserving records. Offer separate disconnect and delete controls.
- **Briefing** starts with verified changes and rules. Add an optional AI summary once those facts are reliable. Calculate amounts, counts and available time in code. Let users inspect sources and choose which sections AI may use. If there is nothing useful to say, show the agenda. Never invent a trend to fill space.

## Starting point

Local review of the repository only. Production data, deployed policies and live user flows still need verification.

| Evidence | First change |
| --- | --- |
| [Home](../web/pages/app.tsx) already summarizes three tools. [Finance](../web/pages/finances.tsx) is 2,305 lines and [Tasks](../web/pages/todo.tsx) is 1,124. | Capture existing behavior in tests. Extract calculations, data access and UI separately as each feature changes. |
| In clearDate, the last database response goes unchecked. Reordering writes one row at a time. | Reproduce failed saves in tests. Move and reorder in one authorized database transaction. Restore the previous view and offer retry on failure. |
| [Sign-in prefetch](../web/lib/warmCaches.ts) loads finance and health into persistent browser storage. [Logout](../web/lib/appCache.ts) attempts cleanup. | Remove sensitive persistent caches, clear old entries on upgrade, cancel outstanding requests on account change and fetch only enabled summaries. |
| [Setup instructions](../README.md) omit several [migrations](../web/supabase/migrations/). The repo tracks 532 root dependency files. | Reconcile schema history in staging before replaying scripts. Establish one workspace lockfile, untrack generated dependencies and verify a fresh install. |
| Local TypeScript check passes. The configured lint command fails. No test script in [web/package.json](../web/package.json). | Repair ESLint configuration and run lint, types, tests and a production build in continuous integration. |

## Architecture

Keep Next.js, TypeScript and Supabase. Use npm workspaces. Keep the web directory in place until deployment settings are verified. Add an [Expo / React Native workspace](https://docs.expo.dev/guides/monorepos/) for iOS and Android. Share business rules and API calls. Build platform-specific navigation, inputs, accessibility and layouts. Native sign-in, notifications, bank linking and device health integrations each need platform testing.

| Location, proposed | Responsibility |
| --- | --- |
| web/ | Existing Next.js routes, feature folders and web controls. Keep current URLs. |
| mobile/ | Expo app. Prove sign-in, Today and task completion on iOS and Android early. |
| packages/core/ | Pure TypeScript for tasks, recurrence, money, time zones, goals and insight rules. No browser or device imports. |
| packages/contracts/ and packages/client/ | Shared validation schemas, typed requests, error handling and query keys scoped to the signed-in account. |
| packages/design/ | Color, spacing and typography tokens. Reuse components where interaction matches. |
| web/pages/api/v1/ and server-only modules | Authenticated endpoints for summaries, multi-step writes, provider callbacks and AI. Keep provider credentials out of client packages. |
| web/supabase/ and a background worker | Versioned schema, policies, transactional functions and durable jobs for imports, reminders and reconciliation. Add the worker with the first asynchronous integration. |

Use one backend with separate feature modules. Keep simple per-user reads behind [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security). Verify identity server-side, derive ownership from the authenticated session and validate every write. Keep elevated credentials restricted to narrowly scoped server jobs. Test access with two users and an anonymous session, including linked records, exports and storage.

Each module declares its navigation, quick actions, Home summary and optional calendar contributions. Keep source records in their own tables. A scheduled block links to a task ID and a goal links to milestones. Store date-only deadlines separately from timed events. Use explicit time zones, stable source IDs and per-user last-seen timestamps. A failed module should display a retry state without taking down Home.

## Delivery order and release checks

### 0 · Establish a safe baseline

1. Walk through sign-in, account switching, task moves, recurring transactions and health logs with test accounts. Record expected results and current failures on desktop and phone.
2. Set up isolated staging with synthetic fixtures. Compare deployed schema and policies with migration history. Verify backup restoration and rehearse upgrades on a copy before touching production.
3. Repair the development checks, remove tracked build dependencies and add smoke tests. Address sensitive caches and the task move failure first.
4. Sketch Home, Tasks and Calendar together at phone and desktop sizes. Test the morning workflow before restyling every screen.

**Exit** when a clean checkout builds, isolation tests pass, a failed task move leaves data intact, and existing records survive a rehearsed upgrade.

### 1 · Ship a useful daily planner

- Build the responsive shell, preferences and shared task service. Preserve backlog, priorities and day ordering. Add quick capture, edit, complete, undo and reschedule.
- Build a calendar with day, week and month views, an agenda and movable time blocks. Treat “Google Maps style” as a zoomable timeline with optional places and travel buffers. Validate that interpretation before adding map services. Start with an internal calendar.
- Build Home from the same data. Keep existing Finance and Health accessible while improving them. Implement one source-linked suggestion, then an opt-in AI briefing with a deterministic fallback.
- Build a small Expo client against the same backend. Create a task on web, schedule it, complete it on a phone and confirm web updates without duplicates.

**Exit** when preferences persist, failed saves are recoverable, midnight and daylight-saving tests pass, overlapping blocks are caught and the daily workflow succeeds without AI. Roll out behind a per-user switch with the old view available during the pilot.

### 2 · Connect planning, tracking and daily habits

| Section | Useful first version | Proof it works |
| --- | --- | --- |
| Ideas | Fast notes, autosave, search, tags and a project outline for problem, approach and next step. | Recover a draft after a failed save and turn it into a linked goal without losing the original. |
| Goals | Target date, measurable milestones, linked tasks and weekly review. | Completing or reopening a milestone recalculates progress and updates Home. |
| Finances | Reconcile accounts, transfers and recurring charges. Add monthly budgets, savings targets and a cash-flow forecast with visible assumptions. | A fixture with a transfer, refund and skipped bill yields the expected balances and forecast. Separate actuals from projections. |
| Health | Simplify the existing daily log for meals, weight, energy and mood. Show weekly patterns and optional reminders. | Edits update the correct local day and missing entries stay distinct from zero. |
| Career | Capture resume, job titles, salary range and currency, location, remote preference and exclusions. Track saved, applied, interview, offer, rejection and withdrawal events. | A timeline and conversion funnel agree with unique applications. Correcting a stage updates both. |
| Daily games | A customizable list of links to original publishers with a local-day checklist. | Opening a link and marking a game played are separate actions. The checklist resets in the user's time zone. |

Release each independently. Add original or authorized embedded games later if there is demand.

### 3 · Connect external data one provider at a time

- **Calendar** starts with read-only busy times. Suggest slots using deadlines, duration, work hours and approved context such as a goal, workout or interview. Explain each suggestion. Recheck conflicts before writing. Enable external writes separately and prevent duplicate events.
- **Finance** starts with [Plaid Transactions](https://plaid.com/docs/api/products/transactions/) in sandbox. Test initial imports, incremental changes, removals, pending-to-posted transitions, reconnects and duplicate notifications. Reconcile manual entries before enabling real accounts. Show sync age and keep manual entry available.
- **Career discovery** uses permitted feeds and employer listings. Deduplicate roles, distinguish undisclosed pay from confirmed matches and explain ranking. Draft materials from verified profile facts. Start with user-reviewed submissions. Later allow opt-in automatic submission only on supported channels, with explicit filters, daily caps, a pause control and a submission history. Pause for unknown answers or attestations. Check uncertain outcomes before retrying.
- **Career tracking** starts with forwarded updates or manual entry. Evaluate [Gmail access and verification requirements](https://developers.google.com/workspace/gmail/api/auth/scopes) before requesting inbox access. Match messages to employer and role, retain minimal status evidence and send ambiguous updates to review. Treat all email and job content as untrusted data that cannot authorize actions.
- **Native apps** expand from the early prototype to the proven workflows. Test secure session storage, deep links, accessibility and offline recovery on physical devices. Release iOS first. Schedule Android once feature parity and device testing costs are clear.

**Exit for each connection** when duplicate events are harmless, revoked access stops jobs, users can disconnect and remove imported data, and failures are visible with a recovery path.

## Privacy and operations before a wider launch

- Keep provider tokens encrypted server-side. Verify webhook authenticity, throttle expensive requests, limit retries and alert on repeated failures. Record action IDs and outcomes without raw email, health details, transaction descriptions or secrets.
- Require explicit permission by source for cross-section recommendations. Default financial, health and inbox content out of AI processing. Send only selected summaries. Keep model output separate from actions that write data or contact employers.
- Offer multi-factor authentication, session revocation, export and deletion. Test account deletion across providers, stored files and queued work. Document retention and recovery procedures before inviting outside users.
- Measure whether users can finish core workflows, how often saves fail and whether sync is stale. Review pilot feedback before adding more integrations.

## Decisions to revisit after the prototype

Confirm the audience and launch model, whether calendar navigation needs a literal map, which finance institutions and job sources matter most, and which data the pilot user wants included in the briefing. None of these decisions needs to delay baseline repairs.
