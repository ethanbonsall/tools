import { HelpCircle, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabaseClient";

const introductions = {
  home: "Review today’s schedule, deadlines and recent activity. Choose what appears here in Settings.",
  todo: "Drag a task to a day to schedule it. Keep unscheduled tasks in the backlog.",
  calendar: "Schedule events and review suggested times for tasks and goals.",
  finances:
    "Track spending and set monthly budgets. Add accounts manually or connect your bank.",
  health: "Log meals, exercise and sleep. Set daily goals in Targets.",
  career:
    "Find jobs and track applications. Add your experience to the Experience Bank to tailor your résumé.",
  ideas: "Save ideas and break them into steps.",
  goals: "Set daily, weekly or one-time goals and track your progress.",
  games: "Opening a game marks it as played. The checklist resets each day.",
  profile:
    "Choose which sections to show and manage your account and integrations.",
};

type Props = { userId?: string | null; pageId: keyof typeof introductions };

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
  label,
  className = "",
}: Props & { label: string; iconOnly?: boolean; className?: string }) {
  const { ready, open, reopen } = useDismissedGuides(userId, pageId);
  if (!ready || open) return null;
  return (
    <button
      type="button"
      onClick={() => {
        reopen();
        requestAnimationFrame(() =>
          document.getElementById("intro-" + pageId)?.focus(),
        );
      }}
      aria-label={label}
      title={label}
      className={`inline-flex h-8 w-8 items-center justify-center text-muted hover:text-ink ${className}`}
    >
      <HelpCircle size={16} aria-hidden="true" />
    </button>
  );
}

export function PageGuide({ userId, pageId }: Props) {
  const { ready, open, dismiss } = useDismissedGuides(userId, pageId);
  if (!ready || !open) return null;
  return (
    <aside
      id={"intro-" + pageId}
      tabIndex={-1}
      aria-label="Page overview"
      className="hb-intro mb-4 flex items-start justify-between gap-3 text-sm leading-relaxed text-muted"
    >
      <p>{introductions[pageId]}</p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss overview"
        className="-mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center hover:text-ink"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </aside>
  );
}
