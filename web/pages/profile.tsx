import { useTurnstile } from "@/components/homebase/Turnstile";
import {
  SectionControls,
  StyleControls,
} from "@/components/homebase/Preferences";
import { IntegrationsSettings } from "@/components/homebase/IntegrationsSettings";
import { AccountDataCard } from "@/components/homebase/AccountDataCard";
import { DeleteConfirm } from "@/components/homebase/DeleteConfirm";
import {
  GuideButton,
  IntegrationsLink,
  PageGuide,
} from "@/components/homebase/PageGuide";
import Head from "next/head";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowLeft, LogOut } from "lucide-react";
import { ProfileSkeleton } from "@/components/tools/Skeleton";
import { signOut, useRequireAuth } from "@/lib/auth";
import { useAppearance } from "@/context/themecontext";
import { DEFAULT_APPEARANCE, isLightAppearance } from "@/lib/appearance";
import { useProfile } from "@/lib/userCache";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { request, supabase } from "@/lib/supabaseClient";

const ADMIN_USER_ID = "7717bda8-8ec1-4e9a-b60d-d44b11780730";
type SuggestionRow = {
  id: number;
  created_at: string;
  user_id: string;
  description: string;
};

export default function ProfilePage() {
  const { user, userId, loading } = useRequireAuth();
  const { appearance, setAppearance, resetAppearance } = useAppearance();
  const client = useQueryClient();
  const profile = useProfile(user);
  const [signingOut, setSigningOut] = useState(false);
  const [draftName, setDraftName] = useState<string>();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [emailReset, setEmailReset] = useState(false);
  const challenge = useTurnstile(emailReset ? "recover" : "change_password");
  const [suggestionText, setSuggestionText] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const isAdmin = userId === ADMIN_USER_ID;
  const name = draftName ?? profile.data?.username ?? user?.username ?? "";

  const suggestionsQuery = useQuery<SuggestionRow[]>({
    queryKey: ["admin-suggestions", userId],
    enabled: Boolean(userId && isAdmin),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("suggestions")
        .select("id, created_at, user_id, description")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as SuggestionRow[];
    },
  });

  const submitSuggestion = useMutation({
    mutationFn: async (description: string) => {
      const { error } = await supabase
        .from("suggestions")
        .insert({ user_id: userId, description });
      if (error) throw error;
    },
    onError: () => toast.error("Couldn’t submit suggestion. Please try again."),
    onSuccess: () => {
      setSuggestionText("");
      toast.success("Suggestion sent");
    },
  });

  const deleteSuggestion = useMutation({
    mutationFn: async (id: number) => {
      const { error } = await supabase
        .from("suggestions")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onError: () => toast.error("Couldn’t remove suggestion."),
    onSuccess: (_, id) => {
      client.setQueryData<SuggestionRow[]>(
        ["admin-suggestions", userId],
        (rows) => rows?.filter((r) => r.id !== id),
      );
    },
  });
  const ready = !!profile.data;
  const profileSave = useMutation({
    mutationFn: async (values: { username: string | null }) => {
      const [{ error }, metaRes] = await Promise.all([
        supabase
          .from("users")
          .upsert({ user_id: userId, ...values }, { onConflict: "user_id" }),
        request({ action: "update_profile", username: values.username }),
      ]);
      if (error || !metaRes.ok) throw error ?? Error("Profile save failed");
    },
    onError: () => toast.error("Couldn’t save your profile. Please try again."),
    onSuccess: (_, values) => {
      client.setQueryData(["profile", userId], values);
      window.dispatchEvent(new Event("hb-login"));
      toast.success("Name saved");
    },
  });
  function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (userId)
      profileSave.mutate({
        username: name.trim() || null,
      });
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword.length < 10) {
      toast.error("New password must be at least 10 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }
    if (emailReset || !challenge.token || changingPassword) return;
    setChangingPassword(true);
    try {
      const res = await request({
        action: "change_password",
        "cf-turnstile-response": challenge.token,
        currentPassword,
        newPassword,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 403) return challenge.notifyFailure();
        toast.error(body.error || "Could not update password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated");
    } catch {
      toast.error("Could not update password. Please try again.");
    } finally {
      challenge.reset();
      setChangingPassword(false);
    }
  }

  async function sendPasswordReset() {
    if (!emailReset || !challenge.token || sendingReset) return;
    setSendingReset(true);
    try {
      const res = await request({
        action: "recover",
        "cf-turnstile-response": challenge.token,
        email: user?.email,
      });
      if (!res.ok) {
        if (res.status === 403) return challenge.notifyFailure();
        toast.error(
          res.status === 429
            ? "Too many reset emails sent. Wait a moment and try again."
            : "Could not send password reset email.",
        );
        return;
      }
      toast.success("Password reset email sent");
      setEmailReset(false);
    } catch {
      toast.error("Could not send password reset email.");
    } finally {
      challenge.reset();
      setSendingReset(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    const { error } = await signOut();
    if (error) {
      setSigningOut(false);
      toast.error("Could not verify sign-out. Reconnect and try again.");
      return;
    }
  }

  if (loading || profile.isPending) {
    return <ProfileSkeleton />;
  }

  return (
    <div className="dashboard-shell pb-24 md:pb-10">
      <Head>
        <title>Settings · Homebase</title>
      </Head>
      <main className="mx-auto flex min-h-svh max-w-2xl flex-col px-4 py-6 sm:px-6">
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
          <IntegrationsLink local />
        </div>
        <PageGuide userId={userId} pageId="profile" />

        <section className="panel p-5">
          <h2 className="mb-4 font-semibold">Appearance</h2>
          <StyleControls />
        </section>
        <section className="panel mt-5 p-5">
          <h2 className="mb-4 font-semibold">Sections and dock</h2>
          <SectionControls />
        </section>
        {userId && <IntegrationsSettings owner={userId} />}
        <form onSubmit={saveProfile} className="panel mt-5 space-y-4 p-5">
          <h2 className="font-semibold">Profile</h2>
          <div>
            <label htmlFor="profile-name" className="mb-1.5 block text-sm font-medium">
              Name
            </label>
            <input
              id="profile-name"
              name="name"
              type="text"
              autoComplete="name"
              autoCapitalize="words"
              maxLength={100}
              value={name}
              onChange={(e) => setDraftName(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none focus:border-mint"
            />
          </div>
          <button
            type="submit"
            disabled={profileSave.isPending || !ready}
            className="w-full rounded-lg bg-mint py-2.5 text-sm font-semibold text-paper disabled:opacity-60"
          >
            {profileSave.isPending ? "Saving…" : "Save name"}
          </button>
        </form>

        <form
          id="password"
          onSubmit={
            emailReset
              ? (e) => {
                  e.preventDefault();
                  void sendPasswordReset();
                }
              : savePassword
          }
          className="panel mt-5 space-y-4 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Password</h2>
            {user?.email && (
              <button
                type="button"
                disabled={sendingReset || changingPassword}
                onClick={() => {
                  challenge.reset();
                  setEmailReset(!emailReset);
                }}
                className="text-xs text-muted hover:text-ink hover:underline disabled:opacity-50"
              >
                {emailReset ? "Back to password change" : "Reset via email"}
              </button>
            )}
          </div>
          {!emailReset && (
            <>
              <div>
                <label
                  htmlFor="profile-current"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted"
                >
                  Current password
                </label>
                <input
                  id="profile-current"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none focus:border-mint"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-new"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted"
                  >
                    New password
                  </label>
                  <input
                    id="profile-new"
                    type="password"
                    required
                    minLength={10}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none focus:border-mint"
                  />
                </div>
                <div>
                  <label
                    htmlFor="profile-confirm"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted"
                  >
                    Confirm new password
                  </label>
                  <input
                    id="profile-confirm"
                    type="password"
                    required
                    minLength={10}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none focus:border-mint"
                  />
                </div>
              </div>
            </>
          )}
          <div className="hb-check-slot">
            {challenge.widget}
            <p className="break-words text-sm text-muted">
              {emailReset
                ? `Send a password reset link to ${user?.email}.`
                : "Use at least 10 characters for your new password."}
            </p>
          </div>
          <button
            type="submit"
            disabled={changingPassword || sendingReset || !challenge.token}
            className="w-full rounded-lg bg-mint py-2.5 text-sm font-semibold text-paper disabled:opacity-60"
          >
            {emailReset
              ? sendingReset
                ? "Sending…"
                : "Send reset link"
              : changingPassword
                ? "Updating…"
                : "Change password"}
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
                onChange={(e) =>
                  setAppearance({
                    background: e.target.value,
                    mode: isLightAppearance({ background: e.target.value })
                      ? "light"
                      : "dark",
                  })
                }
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
                onChange={(e) =>
                  setAppearance({
                    accent: e.target.value,
                    mode: isLightAppearance(appearance) ? "light" : "dark",
                  })
                }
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
                onChange={(e) =>
                  setAppearance({
                    text: e.target.value,
                    mode: isLightAppearance(appearance) ? "light" : "dark",
                  })
                }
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
                onChange={(e) =>
                  setAppearance({
                    boxes: e.target.value,
                    mode: isLightAppearance(appearance) ? "light" : "dark",
                  })
                }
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

        {isAdmin ? (
          <section className="panel mt-5 space-y-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Admin · Suggestions</h2>
              <span className="text-xs text-muted tabular-nums">
                {suggestionsQuery.data?.length ?? 0} total
              </span>
            </div>
            {suggestionsQuery.isPending ? (
              <p className="text-sm text-muted">Loading suggestions…</p>
            ) : suggestionsQuery.isError ? (
              <button
                type="button"
                onClick={() => suggestionsQuery.refetch()}
                className="rounded-full border border-line px-4 py-1.5 text-xs text-muted hover:text-ink"
              >
                Retry loading suggestions
              </button>
            ) : !suggestionsQuery.data?.length ? (
              <p className="text-sm text-muted">No suggestions yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {suggestionsQuery.data.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="whitespace-pre-wrap text-sm text-ink">
                        {item.description}
                      </p>
                      <p className="text-[11px] text-muted tabular-nums">
                        {new Date(item.created_at).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}{" "}
                        · {item.user_id.slice(0, 8)}
                      </p>
                    </div>
                    <DeleteConfirm
                      label="Delete suggestion"
                      armed={confirmDeleteId === item.id}
                      setArmed={(armed) =>
                        setConfirmDeleteId(armed ? item.id : null)
                      }
                      disabled={deleteSuggestion.isPending}
                      onConfirm={() => {
                        setConfirmDeleteId(null);
                        deleteSuggestion.mutate(item.id);
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = suggestionText.trim();
              if (!clean || !userId) return;
              submitSuggestion.mutate(clean);
            }}
            className="panel mt-5 space-y-4 p-5"
          >
            <h2 className="font-semibold">Suggestions</h2>
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted">
                Description
              </label>
              <textarea
                required
                rows={3}
                maxLength={2000}
                placeholder="Share a suggestion or improvement…"
                value={suggestionText}
                onChange={(e) => setSuggestionText(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none focus:border-mint"
              />
            </div>
            <button
              type="submit"
              disabled={submitSuggestion.isPending || !suggestionText.trim()}
              className="w-full rounded-lg bg-mint py-2.5 text-sm font-semibold text-paper disabled:opacity-60"
            >
              {submitSuggestion.isPending ? "Sending…" : "Submit suggestion"}
            </button>
          </form>
        )}

        <AccountDataCard />

        <button
          type="button"
          disabled={signingOut}
          onClick={handleSignOut}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-line py-3 text-sm text-muted hover:border-red-500/40 hover:text-red-400"
        >
          <LogOut className="h-4 w-4" />
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
        <div className="mt-auto flex justify-end pt-4">
          <GuideButton
            userId={userId}
            pageId="profile"
            label="Show page overview"
          />
        </div>
      </main>
    </div>
  );
}
