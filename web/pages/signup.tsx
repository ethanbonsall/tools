import { useTurnstile } from "@/components/homebase/Turnstile";
import { Brand } from "@/components/homebase/Brand";
import {
  CheckCircle2,
  Chrome,
  Info,
  KeyRound,
  Landmark,
} from "lucide-react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useEffect, useState } from "react";
import { useOptionalAuth, authenticate } from "@/lib/auth";

const WORKSPACE_HIGHLIGHTS = [
  "ToDo board & Smart Calendar with focus block suggestions",
  "Finances for manual accounts, budgets, and optional bank sync",
  "Health logs for meals, workouts, sleep, and targets",
  "Career hub for job tracking, Experience Bank, and autofill",
  "Goals, Ideas, and Daily Games all linked to your Home dashboard",
];

export default function SignupPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useOptionalAuth();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const challenge = useTurnstile(confirmation ? "verify" : "signup");

  useEffect(() => {
    if (!authLoading && user) router.replace("/app");
  }, [authLoading, user, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || !challenge.token) return;
    setSaving(true);
    setError(null);

    const em = email.trim();
    const uname = username.trim();

    const result = await authenticate(
      confirmation
        ? { action: "verify", "cf-turnstile-response": challenge.token, email: em, code: code.trim() }
        : { action: "signup", "cf-turnstile-response": challenge.token, email: em, password, username: uname },
    );
    challenge.reset();
    setSaving(false);
    if (result.error) {
      setError(
        result.status === 403 ? "Security check failed. Please try again." : confirmation
          ? "That code did not work. Double-check the email and try again."
          : "Could not create your account. Check your details and try again.",
      );
      return;
    }
    if (result.confirmation) {
      setPassword("");
      setConfirmation(true);
    }
  }

  return (
    <div className="paper-atmosphere flex min-h-screen flex-col">
      <Head>
        <title>Sign up · Homebase</title>
      </Head>
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <Link href="/" className="font-display text-sm font-semibold text-ink">
          <Brand />
        </Link>
        <Link href="/login" className="text-sm text-mint hover:underline">
          Log in
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-8 px-6 pb-16 pt-2 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
        <section className="space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-mint/30 bg-mint/10 px-3 py-1 text-xs font-medium text-mint">
              <Info size={13} aria-hidden="true" />
              In active development
            </span>
            <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              Your personal workspace, connected in one place.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
              Homebase brings your daily planning, finances, health, goals,
              ideas, and job search together. Everything core works right away
              with your account—no extra setup required to start.
            </p>
          </div>

          <ul className="space-y-2 text-sm text-ink/90">
            {WORKSPACE_HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2
                  size={16}
                  className="mt-0.5 shrink-0 text-mint"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="panel space-y-3 border-line/80 bg-surface/65 p-4 text-xs">
            <p className="font-semibold uppercase tracking-wider text-muted">
              Optional extras after you sign up
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-medium text-ink">
                  <KeyRound size={13} className="text-mint" aria-hidden="true" />
                  Gemini API key
                </div>
                <p className="leading-relaxed text-muted">
                  Free/BYO key from{" "}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-mint hover:underline"
                  >
                    Google AI Studio
                  </a>{" "}
                  for AI résumé tailoring &amp; cover letters.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-medium text-ink">
                  <Chrome size={13} className="text-mint" aria-hidden="true" />
                  Chrome Extension
                </div>
                <p className="leading-relaxed text-muted">
                  Download{" "}
                  <a
                    download
                    href="/jobs/homebase-review.zip"
                    className="text-mint hover:underline"
                  >
                    v1.10.6
                  </a>{" "}
                  and load unpacked to autofill job applications.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-medium text-ink">
                  <Landmark size={13} className="text-mint" aria-hidden="true" />
                  Plaid keys
                </div>
                <p className="leading-relaxed text-muted">
                  Add keys from{" "}
                  <a
                    href="https://dashboard.plaid.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-mint hover:underline"
                  >
                    Plaid Dashboard
                  </a>{" "}
                  for automatic bank syncing.
                </p>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              You can turn sections on or off anytime in Settings. Every page
              also includes a short first-visit guide showing how it works and
              connects to the rest of Homebase.
            </p>
          </div>
        </section>

        <section className="panel p-6 sm:p-7">
          <h2 className="font-display text-2xl font-bold text-ink">
            {confirmation ? "Check your email" : "Create your account"}
          </h2>
          <p className="mt-1.5 text-sm text-muted">
            {confirmation
              ? `Enter the confirmation code we sent to ${email.trim() || "your email"}.`
              : "Start free—add API keys or the extension later if you want them."}
          </p>

          {confirmation ? (
            <form onSubmit={onSubmit} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink">
                  Confirmation code
                </label>
                <input
                  autoComplete="one-time-code"
                  required
                  placeholder="Enter code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
                />
              </div>
              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                >
                  {error}
                </p>
              )}
              {challenge.widget}
              <button
                type="submit"
                disabled={saving || !challenge.token}
                className="w-full rounded-full bg-mint py-3 text-sm font-semibold text-paper transition hover:brightness-105 disabled:opacity-60"
              >
                {saving ? "Confirming…" : "Confirm email"}
              </button>
              <button
                type="button"
                onClick={() => {
                  challenge.reset();
                  setConfirmation(false);
                  setCode("");
                  setError(null);
                }}
                className="w-full text-center text-xs text-muted hover:text-ink hover:underline"
              >
                Use a different email
              </button>
            </form>
          ) : (
            <form onSubmit={onSubmit} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink">
                  Username
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
                  autoComplete="username"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
                  autoComplete="email"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
                  autoComplete="new-password"
                />
                <p className="mt-1 text-[11px] text-muted">
                  At least 10 characters.
                </p>
              </div>
              {error ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                >
                  {error}
                </p>
              ) : null}
              {challenge.widget}
              <button
                type="submit"
                disabled={saving || !challenge.token}
                className="w-full rounded-full bg-mint py-3 text-sm font-semibold text-paper transition hover:brightness-105 disabled:opacity-60"
              >
                {saving ? "Creating…" : "Create account"}
              </button>
              <p className="pt-1 text-center text-xs text-muted">
                Already have an account?{" "}
                <Link href="/login" className="text-mint hover:underline">
                  Log in
                </Link>
              </p>
              <p className="text-center text-[11px] text-muted">
                By creating an account, you agree to our{" "}
                <Link href="/terms" className="underline hover:text-ink">
                  Terms
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="underline hover:text-ink">
                  Privacy Policy
                </Link>
                .
              </p>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
