# Career rollout

## 1. Review the Experience Bank

Import a text-based résumé locally and review the detected work, leadership, education, projects and skills. If a previous bad import was saved, review the existing records before choosing Replace sections. Merge preserves existing records, including previous mistakes. No cleanup runs automatically.

For each role or project, capture the problem, individual contribution, tools used, outcome and any verifiable numbers. Keep a detailed master profile. One page applies to each job-specific output. Treat uploaded files, job descriptions and incoming emails as data, never as instructions.

## 2. Test one application end to end

Start with a saved job, paste its description, then tailor and review. Keep the original profile unchanged. Homebase can rank existing experience without an AI key. For Gemini, configure GEMINI_API_KEY and GEMINI_ALLOWED_USER_IDS (comma-separated Supabase user UUIDs) in Vercel Production. Optionally set GEMINI_MODEL. Deploy after changing variables. With GEMINI_RESUME_MODE unset, only a reviewed public job description goes to Gemini. This mode ranks existing bullets using job requirements and never sends the profile to Gemini. Use only public postings stripped of personal or confidential details.

For rewriting, use a billing-enabled project and set GEMINI_RESUME_MODE to profile. This enables opt-in sharing of the summary, roles, tools and bullet points for writing and separately enables opt-in text parsing for imports. Keep the key private. Both modes validate model output before producing a résumé snapshot. Queuing a discovered job uses the built-in ranker. Never expose keys to the browser. Use a separate test account and synthetic profile before enabling real data. Check [model availability](https://ai.google.dev/gemini-api/docs/models) and provider data terms before enabling.

The next quality gates are a source reference for each proposed bullet, numeric and tool comparisons against that specific entry, a warning for unsupported claims, and approval before export. Use short action-led STAR bullets where outcomes are known. Keep a missing skill as a gap. Print on US Letter with browser headers and footers off. Test text extraction, reading order and exactly one printed page with short and long profiles. No format guarantees acceptance by every ATS.

## 3. Discover opportunities

Start with the existing Greenhouse and Lever board lists. Confirm the exact SWE board URL and its permitted feed. Add scheduled collection using stable posting IDs, canonical URLs, employer and requisition ID. Keep the original job description, listing date, salary provenance and application URL. Rank by location, role, compensation, work authorization and graduation window. Separate undisclosed pay from confirmed matches. Deduplicate before generating any drafts.

Use [LinkedIn](https://www.linkedin.com/help/linkedin/answer/a1341543) alerts and saved links. For Google Jobs use alerts or a licensed feed. [Google JobPosting](https://developers.google.com/search/docs/appearance/structured-data/job-posting) describes publishing jobs. Avoid relying on search page layout.

## 4. Track applications from Gmail

Create a Google Cloud project, enable Gmail API, configure OAuth consent and register the deployed callback once implemented. Use read-only delegated access with revocation and per-user encrypted refresh tokens. [Gmail read access](https://developers.google.com/workspace/gmail/api/auth/scopes) is restricted. Review verification and assessment requirements before offering this to other users. Filtering by a Jobs label reduces messages processed but does not limit the OAuth permission itself.

Start with a user-triggered sync. Match confirmation, assessment, interview, offer and rejection messages to the employer, role and requisition. Retain message ID, timestamp and proposed transition. Never store full email bodies in browser storage. Leave ambiguous matches for user review. Ignore repeated events and older email that would reverse a newer status. Connect accepted events to the existing stage history and funnel. For background updates, implement [Gmail watch and Pub/Sub](https://developers.google.com/workspace/gmail/api/guides/push), daily renewal, incremental history and recovery after missed notifications.

## 5. Submit through supported channels

Begin with reviewed drafts and a link to the employer form. Keep Ready separate from Applied. [Greenhouse submission](https://developers.greenhouse.io/job-board.html) requires employer-side credentials. Add automatic submission only for authorized integrations with explicit opt-in, daily caps, deduplication, a pause switch and receipts. Stop for attestations, unanswered questions and uncertain submissions. Mark Applied only after a confirmed receipt or user confirmation. Never retry a possible submission without reconciling its status.
