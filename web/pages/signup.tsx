import { useTurnstile } from "@/components/homebase/Turnstile";
import { Brand } from "@/components/homebase/Brand";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useEffect, useState } from "react";
import { useOptionalAuth, authenticate } from "@/lib/auth";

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
        ? {
            action: "verify",
            "cf-turnstile-response": challenge.token,
            email: em,
            code: code.trim(),
          }
        : {
            action: "signup",
            "cf-turnstile-response": challenge.token,
            email: em,
            password,
            username: uname,
          },
    );
    challenge.reset();
    setSaving(false);
    if (result.error) {
      if (result.status === 403) return challenge.notifyFailure();
      setError(
        confirmation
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
    <div className="hb-auth flex min-h-svh flex-col">
      <Head>
        <title>Sign up · Homebase</title>
      </Head>
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-6 py-5">
        <Link href="/" className="font-display text-sm font-semibold text-ink">
          <Brand />
        </Link>
        <Link href="/login" className="text-sm text-mint hover:underline">
          Log in
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 pb-16">
        <section
          key={confirmation ? "verify" : "signup"}
          className={confirmation ? "hb-auth-step" : undefined}
        >
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            {confirmation ? "Check your email" : "Create your account"}
          </h1>

          {confirmation ? (
            <form onSubmit={onSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="signup-code"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Confirmation code
                </label>
                <input
                  autoFocus
                  id="signup-code"
                  autoComplete="one-time-code"
                  required
                  placeholder="Enter code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
                />
              </div>
              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm text-ink"
                >
                  {error}
                </p>
              )}
              <div className="hb-check-slot">
                {challenge.widget}
                <p className="break-words text-sm text-muted">
                  Enter the code we sent to {email.trim()}.
                </p>
              </div>
              <button
                type="submit"
                disabled={saving || !challenge.token}
                className="w-full rounded-lg bg-mint py-3 text-sm font-semibold text-paper transition hover:brightness-105 disabled:opacity-60"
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
                <label
                  htmlFor="signup-username"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Username
                </label>
                <input
                  id="signup-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
                  autoComplete="username"
                />
              </div>
              <div>
                <label
                  htmlFor="signup-email"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Email
                </label>
                <input
                  id="signup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
                  autoComplete="email"
                />
              </div>
              <div>
                <label
                  htmlFor="signup-password"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Password
                </label>
                <input
                  id="signup-password"
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
                  autoComplete="new-password"
                />
                <p className="mt-1 text-xs text-muted">
                  At least 10 characters.
                </p>
              </div>
              {error ? (
                <p
                  role="alert"
                  className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm text-ink"
                >
                  {error}
                </p>
              ) : null}
              <div className="hb-check-slot">
                {challenge.widget}
                <button
                  type="submit"
                  disabled={saving || !challenge.token}
                  className="w-full rounded-lg bg-mint py-3 text-sm font-semibold text-paper transition hover:brightness-105 disabled:opacity-60"
                >
                  {saving ? "Creating…" : "Create account"}
                </button>
              </div>
              <p className="text-center text-xs text-muted">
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
