import { useTurnstile } from "@/components/homebase/Turnstile";
import { Brand } from "@/components/homebase/Brand";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useEffect, useState } from "react";
import { authenticate } from "@/lib/auth";
import { useOptionalAuth } from "@/lib/auth";
import { request } from "@/lib/supabaseClient";

export default function LoginPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useOptionalAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const challenge = useTurnstile(mode === "reset" ? "recover" : "login");

  useEffect(() => {
    if (!authLoading && user) router.replace("/app");
  }, [authLoading, user, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || !challenge.token) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    if (mode === "reset") {
      try {
        const res = await request({
          action: "recover",
          "cf-turnstile-response": challenge.token,
          email: identifier.trim(),
        });
        if (!res.ok) {
          if (res.status === 403) return challenge.notifyFailure();
          setError(
            res.status === 429
              ? "Too many reset requests. Wait a moment and try again."
              : "Could not send a reset email. Check your email address and try again.",
          );
          return;
        }
        setNotice(
          "If an account exists for that email, a reset link is on the way.",
        );
      } catch {
        setError("Could not send a reset email. Please try again.");
      } finally {
        challenge.reset();
        setSaving(false);
      }
      return;
    }

    const { error: err, status } = await authenticate({
      action: "login",
      "cf-turnstile-response": challenge.token,
      email: identifier.trim(),
      password,
    });
    challenge.reset();
    setSaving(false);
    if (err) {
      if (status === 403) return challenge.notifyFailure();
      setError(
        "Unable to sign in. Check your email and password and try again.",
      );
      return;
    }
  }

  return (
    <div className="hb-auth flex min-h-svh flex-col">
      <Head>
        <title>
          {mode === "reset" ? "Reset password" : "Log in"} · Homebase
        </title>
      </Head>
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-6 py-5">
        <Link href="/" className="font-display text-sm font-semibold text-ink">
          <Brand />
        </Link>
        <Link href="/signup" className="text-sm text-mint hover:underline">
          Sign up
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 pb-16">
        <h1 className="font-display text-3xl font-bold text-ink">
          {mode === "reset" ? "Reset password" : "Log in"}
        </h1>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
              autoComplete="username"
            />
          </div>
          {mode === "login" && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="text-sm font-medium text-ink"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    challenge.reset();
                    setMode("reset");
                    setError(null);
                    setNotice(null);
                  }}
                  className="text-xs text-muted hover:text-ink hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-ink outline-none ring-mint/40 focus:ring-2"
                autoComplete="current-password"
              />
            </div>
          )}
          {error ? (
            <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm text-ink">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-ink">
              {notice}
            </p>
          ) : null}
          <div className="hb-check-slot">
            {challenge.widget}
            <button
              type="submit"
              disabled={saving || !challenge.token}
              className="w-full rounded-lg bg-mint py-3 text-sm font-semibold text-paper transition hover:bg-mint/90 disabled:opacity-60"
            >
              {saving
                ? mode === "reset"
                  ? "Sending…"
                  : "Logging in…"
                : mode === "reset"
                  ? "Send reset link"
                  : "Log in"}
            </button>
          </div>
          {mode === "reset" && (
            <div className="flex items-center justify-between pt-1 text-xs text-muted">
              <button
                type="button"
                onClick={() => {
                  challenge.reset();
                  setMode("login");
                  setError(null);
                  setNotice(null);
                }}
                className="hover:text-ink hover:underline"
              >
                Back to log in
              </button>
              <Link
                href="/reset-password"
                className="hover:text-ink hover:underline"
              >
                Already have a code?
              </Link>
            </div>
          )}
        </form>
      </main>
    </div>
  );
}
