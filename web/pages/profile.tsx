import Head from "next/head";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/router";
import { ArrowLeft, LogOut } from "lucide-react";
import AppNav from "@/components/tools/AppNav";
import { ProfileSkeleton } from "@/components/tools/Skeleton";
import { signOut, useRequireAuth } from "@/lib/auth";
import { useAppearance } from "@/context/themecontext";
import {
  APPEARANCE_PRESETS,
  DEFAULT_APPEARANCE,
  matchingPresetId,
} from "@/lib/appearance";
import {
  patchUserCache,
  readUserCache,
  syncUserFromServer,
} from "@/lib/userCache";
import { supabase } from "@/lib/supabaseClient";

export default function ProfilePage() {
  const router = useRouter();
  const { user, userId, loading } = useRequireAuth();
  const { appearance, setAppearance, resetAppearance } = useAppearance();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || !user) return;
    setEmail(user.email ?? "");

    const cached = readUserCache(userId);
    if (cached) {
      if (cached.username) setUsername(cached.username);
      if (cached.email) setEmail(cached.email);
      return;
    }

    void (async () => {
      try {
        const snap = await syncUserFromServer(userId);
        if (snap.username) setUsername(snap.username);
        if (snap.email) setEmail(snap.email);
        else if (user.email) setEmail(user.email);
      } catch {
        /* ignore */
      }
    })();
  }, [userId, user]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setSaving(true);
    setErr(null);
    setMsg(null);
    const nextUsername = username.trim() || null;
    const nextEmail = email.trim() || user?.email || null;
    const { error } = await supabase.from("users").upsert(
      {
        user_id: userId,
        username: nextUsername,
        email: nextEmail,
      },
      { onConflict: "user_id" }
    );
    setSaving(false);
    if (error) setErr(error.message);
    else {
      patchUserCache(userId, { username: nextUsername, email: nextEmail });
      setMsg("Saved");
    }
  }

  async function handleSignOut() {
    await signOut();
    router.push("/");
  }

  if (loading) {
    return <ProfileSkeleton />;
  }

  return (
    <div className="dashboard-shell pb-24 md:pb-10">
      <Head>
        <title>Profile · Ethan&apos;s Tools</title>
      </Head>
      <AppNav />
      <main className="mx-auto max-w-lg px-4 py-6 sm:px-6">
        <div className="mb-8 flex items-center gap-3">
          <Link
            href="/app"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <h1 className="font-display text-2xl font-bold tracking-tight">Profile</h1>
        </div>

        <form onSubmit={saveProfile} className="panel space-y-4 p-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted">
              Username
            </label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none focus:border-mint"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none focus:border-mint"
            />
          </div>
          {err ? <p className="text-sm text-red-400">{err}</p> : null}
          {msg ? <p className="text-sm text-mint">{msg}</p> : null}
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-full bg-mint py-2.5 text-sm font-semibold text-paper disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save profile"}
          </button>
        </form>

        <section className="panel mt-5 space-y-5 p-5">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted">
            Appearance
          </h2>

          <div>
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">
              Preset
            </div>
            <div className="grid grid-cols-2 gap-2">
              {APPEARANCE_PRESETS.map((preset) => {
                const active = matchingPresetId(appearance) === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAppearance({ ...preset.colors })}
                    className={[
                      "rounded-xl border px-3 py-3 text-left transition",
                      active
                        ? "border-mint bg-mint/10 text-ink"
                        : "border-line text-muted hover:text-ink",
                    ].join(" ")}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-4 w-4 rounded-full border border-line"
                        style={{ background: preset.colors.background }}
                      />
                      <span
                        className="h-4 w-4 rounded-full border border-line"
                        style={{ background: preset.colors.boxes }}
                      />
                      <span
                        className="h-4 w-4 rounded-full"
                        style={{ background: preset.colors.accent }}
                      />
                      <span className="text-sm font-medium text-ink">{preset.label}</span>
                    </div>
                    <div className="mt-1 text-xs text-muted">{preset.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <label className="flex flex-col items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">Background</span>
              <input
                type="color"
                value={appearance.background}
                onChange={(e) => setAppearance({ background: e.target.value })}
                className="h-12 w-12 cursor-pointer rounded-full border border-line bg-transparent p-0.5"
              />
            </label>
            <label className="flex flex-col items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">Accent</span>
              <input
                type="color"
                value={appearance.accent}
                onChange={(e) => setAppearance({ accent: e.target.value })}
                className="h-12 w-12 cursor-pointer rounded-full border border-line bg-transparent p-0.5"
              />
            </label>
            <label className="flex flex-col items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">Text</span>
              <input
                type="color"
                value={appearance.text}
                onChange={(e) => setAppearance({ text: e.target.value })}
                className="h-12 w-12 cursor-pointer rounded-full border border-line bg-transparent p-0.5"
              />
            </label>
            <label className="flex flex-col items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">Boxes</span>
              <input
                type="color"
                value={appearance.boxes}
                onChange={(e) => setAppearance({ boxes: e.target.value })}
                className="h-12 w-12 cursor-pointer rounded-full border border-line bg-transparent p-0.5"
              />
            </label>
          </div>

          <div
            className="rounded-xl border p-4"
            style={{
              background: appearance.background,
              borderColor: appearance.accent,
              color: appearance.text,
            }}
          >
            <div className="text-xs opacity-60">Preview</div>
            <div
              className="mt-3 rounded-lg border p-3"
              style={{
                background: appearance.boxes,
                borderColor: appearance.accent + "66",
              }}
            >
              <div className="font-display text-lg font-semibold">Ethan&apos;s Tools</div>
              <div
                className="mt-3 h-1.5 w-2/3 rounded-full"
                style={{ background: appearance.accent }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={resetAppearance}
            className="w-full rounded-full border border-line py-2.5 text-sm text-muted hover:text-ink"
          >
            Reset to default
            <span className="ml-2 text-[10px] opacity-60">
              {DEFAULT_APPEARANCE.background} / {DEFAULT_APPEARANCE.accent}
            </span>
          </button>
        </section>

        <section className="panel mt-5 space-y-4 p-5">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted">
            Todo week layout
          </h2>
          <p className="text-sm text-muted">
            Choose how days are arranged on phone and desktop.
          </p>

          <div>
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">
              Mobile
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAppearance({ mobile: true })}
                className={[
                  "rounded-xl border px-3 py-3 text-left transition",
                  appearance.mobile
                    ? "border-mint bg-mint/10 text-ink"
                    : "border-line text-muted hover:text-ink",
                ].join(" ")}
              >
                <div className="text-sm font-medium text-ink">Stacked</div>
                <div className="mt-1 text-xs text-muted">Days on top of each other</div>
              </button>
              <button
                type="button"
                onClick={() => setAppearance({ mobile: false })}
                className={[
                  "rounded-xl border px-3 py-3 text-left transition",
                  !appearance.mobile
                    ? "border-mint bg-mint/10 text-ink"
                    : "border-line text-muted hover:text-ink",
                ].join(" ")}
              >
                <div className="text-sm font-medium text-ink">Scroll</div>
                <div className="mt-1 text-xs text-muted">Swipe across the week</div>
              </button>
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">
              Desktop
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAppearance({ desktop: true })}
                className={[
                  "rounded-xl border px-3 py-3 text-left transition",
                  appearance.desktop
                    ? "border-mint bg-mint/10 text-ink"
                    : "border-line text-muted hover:text-ink",
                ].join(" ")}
              >
                <div className="text-sm font-medium text-ink">Side by side</div>
                <div className="mt-1 text-xs text-muted">Full week in columns</div>
              </button>
              <button
                type="button"
                onClick={() => setAppearance({ desktop: false })}
                className={[
                  "rounded-xl border px-3 py-3 text-left transition",
                  !appearance.desktop
                    ? "border-mint bg-mint/10 text-ink"
                    : "border-line text-muted hover:text-ink",
                ].join(" ")}
              >
                <div className="text-sm font-medium text-ink">Scroll</div>
                <div className="mt-1 text-xs text-muted">Swipe across the week</div>
              </button>
            </div>
          </div>
        </section>

        <button
          type="button"
          onClick={handleSignOut}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-line py-3 text-sm text-muted hover:border-red-500/40 hover:text-red-400"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </main>
    </div>
  );
}
