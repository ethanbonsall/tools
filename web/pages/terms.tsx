import Head from "next/head";
import Link from "next/link";
import { Brand } from "@/components/homebase/Brand";

const EFFECTIVE_DATE = "January 1, 2027";

export default function TermsPage() {
  return (
    <div className="paper-atmosphere min-h-screen">
      <Head>
        <title>Terms of Service · Homebase</title>
        <meta
          name="description"
          content="Terms governing the use of Homebase."
        />
      </Head>
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-5">
        <Link href="/" className="font-display text-sm font-semibold text-ink">
          <Brand />
        </Link>
        <Link href="/login" className="text-sm text-mint hover:underline">
          Log in
        </Link>
      </header>
      <main className="mx-auto max-w-3xl space-y-8 px-6 pb-20 pt-4 text-sm leading-relaxed text-ink/90">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-mint">
            Legal · Draft
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold text-ink">
            Terms of Service
          </h1>
          <p className="mt-2 text-xs text-muted">
            Effective {EFFECTIVE_DATE}. Review carefully before broad public
            launch.
          </p>
        </div>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            1. Active development &amp; service scope
          </h2>
          <p>
            Homebase is provided as an active-development productivity and
            tracking application on an &ldquo;as is&rdquo; and &ldquo;as
            available&rdquo; basis. Features, layouts, and optional integrations
            may change over time.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            2. Your account &amp; responsibilities
          </h2>
          <p>
            You are responsible for keeping your password and any third-party
            API keys (Gemini, Plaid) secure, and for any activity performed
            under your account. Do not attempt to access another user&apos;s
            data, bypass rate limits, or disrupt the service.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            3. Not professional advice
          </h2>
          <p>
            Financial summaries, budgeting tools, health logs, and AI-drafted
            career documents are provided for personal organization only. They
            do not constitute financial, medical, tax, or legal advice. Always
            review AI-generated text and job application answers before
            submitting them.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            4. Third-party integrations
          </h2>
          <p>
            Use of optional services—including Plaid, Google Gemini, Google Apps
            Script, and the Chrome extension—is subject to each provider&apos;s
            own terms and privacy policies. You are responsible for any usage
            fees billed to your own API keys.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            5. Your content &amp; termination
          </h2>
          <p>
            You retain ownership of the data you upload to Homebase. You can
            export your data or permanently delete your account at any time in{" "}
            <Link href="/profile" className="text-mint hover:underline">
              Settings
            </Link>
            . We may suspend accounts that abuse the service or violate these
            terms.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            6. Limitation of liability
          </h2>
          <p>
            To the fullest extent permitted by law, Homebase and its operator
            are not liable for indirect, incidental, or consequential damages,
            including data loss, missed deadlines, third-party API charges, or
            rejected job applications.
          </p>
        </section>

        <div className="flex flex-wrap items-center gap-4 border-t border-line pt-6 text-xs text-muted">
          <Link href="/privacy" className="hover:text-ink hover:underline">
            Privacy Policy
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
