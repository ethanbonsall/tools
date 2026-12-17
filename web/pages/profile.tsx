import {
  SectionControls,
  StyleControls,
} from "@/components/homebase/Preferences";
import Head from "next/head";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/router";
import { ArrowLeft, LogOut } from "lucide-react";
import { ProfileSkeleton } from "@/components/tools/Skeleton";
import { signOut, useRequireAuth } from "@/lib/auth";
import { useAppearance } from "@/context/themecontext";
import { DEFAULT_APPEARANCE } from "@/lib/appearance";
import { useProfile } from "@/lib/userCache";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabaseClient";

export default function ProfilePage() {
  const router = useRouter();
  const { user, userId, loading } = useRequireAuth();
  const { appearance, setAppearance, resetAppearance } = useAppearance();
  const client = useQueryClient();
  const profile = useProfile(user);
  const [draftName, setUsername] = useState<string>();
  const [draftEmail, setEmail] = useState<string>();
  const username = draftName ?? profile.data?.username ?? "";
  const email = draftEmail ?? profile.data?.email ?? user?.email ?? "";
  const ready = !!profile.data;
  const profileSave = useMutation({
    mutationFn: async (values: {
      username: string | null;
      email: string | null;
    }) => {
      const { error } = await supabase
        .from("users")
        .upsert({ user_id: userId, ...values }, { onConflict: "user_id" });
      if (error) throw error;
    },
    onError: () => toast.error("Couldn’t save your profile. Please try again."),
    onSuccess: (_, values) => {
      client.setQueryData(["profile", userId], values);
      toast.success("Profile saved");
    },
  });
  function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (userId)
      profileSave.mutate({
        username: username.trim() || null,
        email: email.trim() || user?.email || null,
      });
  }

  async function handleSignOut() {
    const { error } = await signOut();
    if (error) {
      toast.error("Could not verify sign-out. Reconnect and try again.");
      return;
    }
    router.push("/");
  }

  if (loading || profile.isPending) {
    return <ProfileSkeleton />;
  }

  return (
    <div className="dashboard-shell pb-24 md:pb-10">
      <Head>
        <title>Settings · Homebase</title>
      </Head>
      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
        <div className="mb-8 flex items-center gap-3">
          <Link
            href="/app"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Settings
          </h1>
        </div>

        <section className="panel p-5">
          <h2 className="mb-4 font-semibold">Appearance</h2>
          <StyleControls />
        </section>
        <section className="panel mt-5 p-5">
          <h2 className="mb-4 font-semibold">Sections and dock</h2>
          <SectionControls />
        </section>
        <form onSubmit={saveProfile} className="panel mt-5 space-y-4 p-5">
          <h2 className="font-semibold">Profile</h2>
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
              Contact email (does not change sign-in)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none focus:border-mint"
            />
          </div>
          <button
            type="submit"
            disabled={profileSave.isPending || !ready}
            className="w-full rounded-full bg-mint py-2.5 text-sm font-semibold text-paper disabled:opacity-60"
          >
            {profileSave.isPending ? "Saving…" : "Save profile"}
          </button>
        </form>
        <details className="panel mt-5 space-y-5 p-5">
          <summary className="cursor-pointer font-semibold">
            Custom colors
          </summary>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <label className="flex flex-col items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">
                Background
              </span>
              <input
                type="color"
                value={appearance.background}
                onChange={(e) => setAppearance({ background: e.target.value })}
                className="h-12 w-12 cursor-pointer rounded-full border border-line bg-transparent p-0.5"
              />
            </label>
            <label className="flex flex-col items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">
                Accent
              </span>
              <input
                type="color"
                value={appearance.accent}
                onChange={(e) => setAppearance({ accent: e.target.value })}
                className="h-12 w-12 cursor-pointer rounded-full border border-line bg-transparent p-0.5"
              />
            </label>
            <label className="flex flex-col items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">
                Text
              </span>
              <input
                type="color"
                value={appearance.text}
                onChange={(e) => setAppearance({ text: e.target.value })}
                className="h-12 w-12 cursor-pointer rounded-full border border-line bg-transparent p-0.5"
              />
            </label>
            <label className="flex flex-col items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">
                Boxes
              </span>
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
              <div className="font-display text-lg font-semibold">Homebase</div>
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
        </details>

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
                <div className="mt-1 text-xs text-muted">
                  Days on top of each other
                </div>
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
                <div className="mt-1 text-xs text-muted">
                  Swipe across the week
                </div>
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
                <div className="mt-1 text-xs text-muted">
                  Full week in columns
                </div>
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
                <div className="mt-1 text-xs text-muted">
                  Swipe across the week
                </div>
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
