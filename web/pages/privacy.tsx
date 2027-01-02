import Head from "next/head";
import Link from "next/link";
import { Brand } from "@/components/homebase/Brand";

const EFFECTIVE_DATE = "January 1, 2027";

export default function PrivacyPage() {
  return (
    <div className="paper-atmosphere min-h-screen">
      <Head>
        <title>Privacy Policy · Homebase</title>
        <meta
          name="description"
          content="How Homebase collects, stores, protects, and deletes your personal data."
        />
      </Head>
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between border-b border-line px-6 py-4">
        <Link href="/" className="font-display text-sm font-semibold text-ink">
          <Brand />
        </Link>
        <Link href="/login" className="hb-ghost">
          Log in
        </Link>
      </header>
      <main className="mx-auto max-w-3xl space-y-8 px-6 pb-20 pt-8 text-sm leading-relaxed text-ink/90">
        <div className="border-b border-line pb-5">
          <p className="hb-badge">Legal · Draft</p>
          <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-ink">
            Privacy Policy
          </h1>
          <p className="mt-2 text-xs text-muted">
            Effective {EFFECTIVE_DATE}. Review carefully before broad public
            launch.
          </p>
        </div>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            1. What we collect
          </h2>
          <p>
            When you create a Homebase account, we store only the data you
            choose to enter or connect:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>
              <strong className="text-ink">Account data:</strong> email address,
              username, hashed password (managed by Supabase Auth), appearance
              and navigation preferences, and dismissed guide states.
            </li>
            <li>
              <strong className="text-ink">Productivity data:</strong> to-do
              tasks, calendar events, ideas, goals, and daily puzzle check-offs.
            </li>
            <li>
              <strong className="text-ink">Financial data:</strong> manual
              account balances, recurring bills, budgets, imported Apple Card
              CSV transactions, and—if you opt in—linked bank account metadata
              and transactions via Plaid.
            </li>
            <li>
              <strong className="text-ink">Health data:</strong> meals,
              workouts, mood, energy, sleep, weight entries, and personal
              targets.
            </li>
            <li>
              <strong className="text-ink">Career data:</strong> job
              applications, Experience Bank history, résumé/cover letter drafts,
              screening Q&amp;A, and optional private PDF transcripts.
            </li>
            <li>
              <strong className="text-ink">Optional API keys:</strong> if you
              save your own Gemini or Plaid credentials, they are encrypted on
              the server with AES-256-GCM bound to your account ID and never
              returned in plaintext to the browser.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            2. How we use your data
          </h2>
          <p>
            We use your data strictly to operate Homebase features for your
            account. We do <strong className="text-ink">not</strong> sell your
            personal, financial, health, or career data, and we do not run
            third-party advertising trackers.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            3. Third-party service providers
          </h2>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>
              <strong className="text-ink">Supabase</strong> — database,
              authentication, and private file storage (
              <code className="rounded bg-ink/5 px-1 py-0.5 text-[12px] text-ink">
                career-documents
              </code>{" "}
              bucket, owner-only access).
            </li>
            <li>
              <strong className="text-ink">Cloudflare Turnstile</strong> checks
              browser and network signals to help prevent automated sign-ins,
              registrations, password changes, recovery and account deletion.
              Homebase or Supabase sends the verification token to Cloudflare
              without your password or email code.
            </li>
            <li>
              <strong className="text-ink">Upstash Redis</strong> — short-lived
              request counts help prevent abuse. Counter keys use keyed hashes
              of network addresses, account identifiers or credentials. We do
              not send raw identifiers or application content to Redis.
            </li>
            <li>
              <strong className="text-ink">Vercel</strong> — web hosting,
              serverless API execution, and privacy-focused page-view analytics.
            </li>
            <li>
              <strong className="text-ink">Plaid (optional)</strong> — only used
              if you connect bank accounts.
            </li>
            <li>
              <strong className="text-ink">Google Gemini (optional)</strong> —
              can receive job descriptions, résumé text, experience, saved
              answers and application details for imports, matching, tailored
              documents, follow-ups and answer drafts. Scheduled discovery and
              preparation can run without a manual request.
            </li>
            <li>
              <strong className="text-ink">
                Google Apps Script (optional)
              </strong>{" "}
              — can read mail, label job messages and create drafts in your
              Google account if enabled. Homebase stores job details, subjects,
              message identifiers, dates and status updates. Removing Homebase
              does not remove Google scripts, labels or drafts. Disable triggers
              and revoke access separately in Google.
            </li>
            <li>
              Job boards and employer sites receive requests for listings and
              application forms. The optional Chrome extension reads form fields
              and keeps listing context in browser session storage. Employers
              may retain entries and uploads before submission.
            </li>
            <li>
              Scheduled jobs can run through GitHub Actions and Supabase.
              Hosting and automation providers may retain operational logs.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            4. Security &amp; browser storage
          </h2>
          <p>
            Sessions use HttpOnly, Secure, SameSite=Lax cookies over HTTPS, and
            PostgreSQL Row Level Security isolates every account&apos;s rows and
            private files. Low-risk slices (tasks, appearance, ideas, goals,
            daily games) are cached locally in IndexedDB and cleared on logout.
            Downloaded files, browser autofill and extension session data are
            separate from this cache.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            5. Your rights: export &amp; deletion
          </h2>
          <p>
            You can download a JSON copy of your account records or permanently
            delete your account (including database records and uploaded
            transcripts) at any time from{" "}
            <Link href="/profile" className="text-mint hover:underline">
              Settings → Data &amp; Account
            </Link>
            . Exports include integration metadata and transcript details.
            Download the transcript separately in Career. Passwords, tokens and
            encrypted credentials are excluded. Deletion can disconnect banks
            and remove files before it finishes. Retry if interrupted. Private
            backup copies may remain until rotated or deleted. Copies already
            held by other services are outside this process.
          </p>
        </section>

        <div className="flex flex-wrap items-center gap-4 border-t border-line pt-6 text-xs text-muted">
          <Link href="/terms" className="hover:text-ink hover:underline">
            Terms of Service
          </Link>
          <Link href="/signup" className="hover:text-ink hover:underline">
            Sign up
          </Link>
          <Link href="/" className="hover:text-ink hover:underline">
            Back to Homebase
          </Link>
        </div>
      </main>
    </div>
  );
}
