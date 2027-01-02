import Link from "next/link";
import { type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Chrome,
  Compass,
  HelpCircle,
  Info,
  KeyRound,
  Landmark,
  Mail,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabaseClient";

export type GuideLink = {
  label: string;
  href: string;
  note: string;
};

type PageGuideProps = {
  userId?: string | null;
  pageId: string;
  title: string;
  summary: string;
  steps?: string[];
  links?: GuideLink[];
  setupNote?: ReactNode;
  hideTrigger?: boolean;
  className?: string;
};

function guidesKey(userId: string | null | undefined) {
  return ["profile", userId, "dismissed_guides"] as const;
}

function useDismissedGuides(userId: string | null | undefined, pageId: string) {
  const client = useQueryClient();
  const key = guidesKey(userId);

  const query = useQuery<string[]>({
    queryKey: key,
    enabled: Boolean(userId),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("users")
        .select("dismissed_guides")
        .eq("user_id", userId!)
        .maybeSingle();
      if (error) throw error;
      const raw = data?.dismissed_guides;
      return Array.isArray(raw)
        ? raw.filter((item): item is string => typeof item === "string")
        : [];
    },
  });

  const update = useMutation({
    mutationFn: async (next: string[]) => {
      if (!userId) return;
      const { error } = await supabase
        .from("users")
        .upsert(
          { user_id: userId, dismissed_guides: next },
          { onConflict: "user_id" },
        );
      if (error) throw error;
    },
    onMutate: async (next) => {
      await client.cancelQueries({ queryKey: key });
      const prev = client.getQueryData<string[]>(key) ?? [];
      client.setQueryData<string[]>(key, next);
      return prev;
    },
    onError: (_err, _next, prev) => {
      if (prev) client.setQueryData<string[]>(key, prev);
      toast.error("Couldn’t save guide preference. Please try again.");
    },
  });

  const list = query.data ?? [];
  const dismissed = list.includes(pageId);

  function setDismissed(shouldDismiss: boolean) {
    if (!userId) return;
    const next = shouldDismiss
      ? Array.from(new Set([...list, pageId]))
      : list.filter((id) => id !== pageId);
    update.mutate(next);
  }

  return {
    ready: Boolean(userId) && query.isSuccess,
    open: !dismissed,
    dismiss: () => setDismissed(true),
    reopen: () => setDismissed(false),
  };
}

export function GuideButton({
  userId,
  pageId,
  label = "Guide",
  icon = "help",
  iconOnly = false,
  className = "",
}: {
  userId?: string | null;
  pageId: string;
  label?: string;
  icon?: "help" | "info";
  iconOnly?: boolean;
  className?: string;
}) {
  const { ready, open, reopen } = useDismissedGuides(userId, pageId);
  if (!userId || !ready || open) return null;
  const Icon = icon === "info" ? Info : HelpCircle;
  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={reopen}
        aria-label={label}
        title={label}
        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-surface/60 text-muted transition hover:border-mint/40 hover:text-ink ${className}`}
      >
        <Icon size={14} aria-hidden="true" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={reopen}
      className={`inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/60 px-2.5 py-1 text-xs font-medium text-muted transition hover:border-mint/40 hover:text-ink ${className}`}
    >
      <Icon size={13} aria-hidden="true" />
      {label}
    </button>
  );
}

export function PageGuide({
  userId,
  pageId,
  title,
  summary,
  steps,
  links,
  setupNote,
  hideTrigger = false,
  className = "",
}: PageGuideProps) {
  const { ready, open, dismiss, reopen } = useDismissedGuides(userId, pageId);

  if (!userId || !ready) return null;

  if (!open) {
    if (hideTrigger) return null;
    return (
      <div className={`mb-3 flex justify-end ${className}`}>
        <button
          type="button"
          onClick={reopen}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/60 px-2.5 py-1 text-xs font-medium text-muted transition hover:border-mint/40 hover:text-ink"
        >
          <HelpCircle size={13} aria-hidden="true" />
          Guide
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label={`${title} guide`}
      className={`panel mb-4 border-mint/25 bg-surface/75 p-4 text-sm ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-mint/15 text-mint">
            <Compass size={15} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-mint">
              First-visit guide
            </p>
            <h2 className="font-display text-base font-semibold text-ink">
              {title}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={`Dismiss ${title} guide`}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-medium text-muted transition hover:border-mint/40 hover:text-ink"
        >
          Got it
          <X size={13} aria-hidden="true" />
        </button>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-muted sm:text-sm">
        {summary}
      </p>

      {steps && steps.length > 0 && (
        <ul className="mt-3 grid gap-1.5 text-xs text-ink/90 sm:grid-cols-2">
          {steps.map((step) => (
            <li
              key={step}
              className="flex items-start gap-2 rounded-lg border border-line/70 bg-paper/50 px-2.5 py-2 leading-snug"
            >
              <span
                className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-mint"
                aria-hidden="true"
              />
              <span>{step}</span>
            </li>
          ))}
        </ul>
      )}

      {links && links.length > 0 && (
        <div className="mt-3 border-t border-line/70 pt-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
            How it connects
          </p>
          <div className="flex flex-wrap gap-2">
            {links.map((item) => (
              <Link
                key={item.href + item.label}
                href={item.href}
                className="group inline-flex items-center gap-1.5 rounded-full border border-line bg-paper/60 px-3 py-1 text-xs text-ink transition hover:border-mint/50"
              >
                <span className="font-medium text-mint">{item.label}</span>
                <span className="text-muted">· {item.note}</span>
                <ArrowRight
                  size={11}
                  className="text-muted transition group-hover:translate-x-0.5 group-hover:text-mint"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </div>
      )}

      {setupNote && (
        <div className="mt-3 rounded-xl border border-line/80 bg-paper/60 px-3 py-2.5 text-xs leading-relaxed text-muted">
          {setupNote}
        </div>
      )}
    </aside>
  );
}

export function SetupBanner({
  userId,
  hideTrigger = false,
  className = "",
}: {
  userId?: string | null;
  hideTrigger?: boolean;
  className?: string;
}) {
  const { ready, open, dismiss, reopen } = useDismissedGuides(
    userId,
    "setup-overview",
  );

  if (!userId || !ready) return null;

  if (!open) {
    if (hideTrigger) return null;
    return (
      <div className={`mb-3 flex justify-end ${className}`}>
        <button
          type="button"
          onClick={reopen}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/60 px-2.5 py-1 text-xs font-medium text-muted transition hover:border-mint/40 hover:text-ink"
        >
          <Info size={13} aria-hidden="true" />
          Setup info
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Homebase active development and setup info"
      className={`panel mb-4 border-mint/30 bg-surface/80 p-4 text-sm sm:p-5 ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-mint/15 text-mint">
            <Info size={15} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-mint">
              Active development · Optional setup
            </p>
            <h2 className="font-display text-base font-semibold text-ink">
              Welcome to Homebase
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss setup info"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-medium text-muted transition hover:border-mint/40 hover:text-ink"
        >
          Dismiss
          <X size={13} aria-hidden="true" />
        </button>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-muted sm:text-sm">
        Homebase is in active development and features are still evolving. Core
        tools—ToDo, Smart Calendar, Health, Ideas, Goals, manual Finances, and
        basic Career tracking—work out of the box. Add any of the optional
        integrations below to unlock everything.
      </p>

      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-line/80 bg-paper/55 p-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-ink">
            <KeyRound size={14} className="text-mint" aria-hidden="true" />
            Gemini API key
          </div>
          <p className="mt-1 leading-relaxed text-muted">
            Unlocks AI résumé tailoring, cover letters, screening drafts, and
            PDF résumé import. Get a key at{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-mint underline-offset-2 hover:underline"
            >
              Google AI Studio
            </a>{" "}
            and save it in{" "}
            <Link
              href="/profile"
              className="text-mint underline-offset-2 hover:underline"
            >
              Settings
            </Link>
            .
          </p>
        </div>

        <div className="rounded-xl border border-line/80 bg-paper/55 p-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-ink">
            <Chrome size={14} className="text-mint" aria-hidden="true" />
            Chrome Extension (v1.10.6)
          </div>
          <p className="mt-1 leading-relaxed text-muted">
            Autofills job applications, attaches PDF résumés, and captures job
            postings.{" "}
            <a
              download
              href="/jobs/homebase-review.zip"
              className="text-mint underline-offset-2 hover:underline"
            >
              Download zip
            </a>
            , unzip, open <code className="text-ink/85">chrome://extensions</code>
            , turn on Developer mode, and click Load unpacked.
          </p>
        </div>

        <div className="rounded-xl border border-line/80 bg-paper/55 p-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-ink">
            <Landmark size={14} className="text-mint" aria-hidden="true" />
            Plaid bank sync (optional)
          </div>
          <p className="mt-1 leading-relaxed text-muted">
            Automatically pulls bank balances and transactions into{" "}
            <Link
              href="/finances"
              className="text-mint underline-offset-2 hover:underline"
            >
              Finances
            </Link>
            . Get production keys from{" "}
            <a
              href="https://dashboard.plaid.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-mint underline-offset-2 hover:underline"
            >
              Plaid Dashboard
            </a>{" "}
            and add them in{" "}
            <Link
              href="/profile"
              className="text-mint underline-offset-2 hover:underline"
            >
              Settings
            </Link>
            . Manual accounts always work without Plaid.
          </p>
        </div>

        <div className="rounded-xl border border-line/80 bg-paper/55 p-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-ink">
            <Mail size={14} className="text-mint" aria-hidden="true" />
            Gmail sync (optional)
          </div>
          <p className="mt-1 leading-relaxed text-muted">
            Connects Google Apps Script to automatically track application stage
            updates and draft recruiter follow-ups inside the{" "}
            <Link
              href="/career"
              className="text-mint underline-offset-2 hover:underline"
            >
              Career → Gmail
            </Link>{" "}
            tab.
          </p>
        </div>
      </div>

      <p className="mt-3 text-[11px] text-muted">
        Keys you add are encrypted per account on the server. Each page also has
        a small <strong>Guide</strong> button if you want to reopen its
        walkthrough later.
      </p>
    </section>
  );
}
