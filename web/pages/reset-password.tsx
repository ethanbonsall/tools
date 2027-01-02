import { toast } from "sonner";
import { useTurnstile } from "@/components/homebase/Turnstile";
import { Brand } from "@/components/homebase/Brand";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useEffect, useState } from "react";
import { request } from "@/lib/supabaseClient";

type RecoveryTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

export default function ResetPasswordPage() {
  const router = useRouter();
  const [tokens, setTokens] = useState<RecoveryTokens | null>(null);
  const [tokenHash, setTokenHash] = useState<string>("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [saving, setSaving] = useState(false);
  const challenge = useTurnstile("reset_password");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hashParams = new URLSearchParams(
      window.location.hash.replace(/^#/, ""),
    );
    const accessToken = hashParams.get("access_token");
    const refreshToken = hashParams.get("refresh_token") ?? "";
    const expiresIn = Number(hashParams.get("expires_in") ?? "3600");
    if (accessToken) {
      queueMicrotask(() =>
        setTokens({ accessToken, refreshToken, expiresIn: expiresIn || 3600 }),
      );
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
      return;
    }
    const queryParams = new URLSearchParams(window.location.search);
    const th = queryParams.get("token_hash");
    if (th) {
      queueMicrotask(() => setTokenHash(th));
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || !challenge.token) return;
    if (password.length < 10) {
      toast.error("Password must be at least 10 characters.");
      return;
    }
    if (password !== confirm) {
      toast.error("Passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      const payload = tokens
        ? {
            action: "reset_password",
            password,
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            expiresIn: tokens.expiresIn,
          }
        : tokenHash
          ? { action: "reset_password", password, tokenHash }
          : {
              action: "reset_password",
              password,
              email: email.trim(),
              code: code.trim(),
            };

      const res = await request({
        ...payload,
        "cf-turnstile-response": challenge.token,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 403) return challenge.notifyFailure();
        toast.error(
          body.error || "Could not reset password. Request a new reset link.",
        );
        return;
      }
      const didSignIn = Boolean(body.user);
      setSignedIn(didSignIn);
      setDone(true);
      if (didSignIn) {
        window.dispatchEvent(new Event("hb-login"));
        window.setTimeout(() => void router.replace("/app"), 900);
      }
    } catch {
      toast.error("Could not reset password. Please try again.");
    } finally {
      challenge.reset();
      setSaving(false);
    }
  }

  const hasLinkToken = Boolean(tokens || tokenHash);

  return (
    <div className="hb-auth flex min-h-svh flex-col">
      <Head>
        <title>Set new password · Homebase</title>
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
        <h1 className="font-display text-3xl font-bold text-ink">
          Set a new password
        </h1>
        <p className="mt-2 text-sm text-muted">
          {hasLinkToken
            ? "Choose a new password for your account."
            : "Enter the email and recovery code you received, plus your new password."}
        </p>

        {done ? (
          <div className="mt-6 space-y-4">
            <p className="hb-alert" data-status="success">
              {signedIn
                ? "Password updated. Taking you back to Homebase…"
                : "Password updated. You can now log in with your new password."}
            </p>
            <Link
              href={signedIn ? "/app" : "/login"}
              className="hb-primary w-full"
            >
              {signedIn ? "Go to Homebase" : "Log in"}
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            {!hasLinkToken && (
              <>
                <div>
                  <label
                    htmlFor="reset-password-email"
                    className="hb-label"
                  >
                    Email
                  </label>
                  <input
                    id="reset-password-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="hb-input"
                    autoComplete="email"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reset-password-code"
                    className="hb-label"
                  >
                    Recovery code
                  </label>
                  <input
                    id="reset-password-code"
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="hb-input"
                    autoComplete="one-time-code"
                  />
                </div>
              </>
            )}
            <div>
              <label
                htmlFor="reset-password-new"
                className="hb-label"
              >
                New password
              </label>
              <input
                id="reset-password-new"
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="hb-input"
                autoComplete="new-password"
              />
            </div>
            <div>
              <label
                htmlFor="reset-password-confirm"
                className="hb-label"
              >
                Confirm new password
              </label>
              <input
                id="reset-password-confirm"
                type="password"
                required
                minLength={10}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="hb-input"
                autoComplete="new-password"
              />
            </div>
            <div className="hb-check-slot">
              {challenge.widget}
              <p className="text-sm text-muted">
                Use at least 10 characters for your new password.
              </p>
            </div>
            <button
              type="submit"
              disabled={saving || !challenge.token}
              className="hb-primary w-full"
            >
              {saving ? "Updating…" : "Update password"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
