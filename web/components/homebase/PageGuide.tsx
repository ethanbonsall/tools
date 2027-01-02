import { useEffect, useRef } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ChevronRight, HelpCircle, Plug, X } from "lucide-react";
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabaseClient";

const introductions = {
  home: (
    <>
      <p>
        Open a summary to see the full section. Use <strong>Customize</strong>{" "}
        to choose what appears on your dashboard.
      </p>
      <p>
        Use <strong>Quick add</strong> to capture a task or idea without leaving
        Home. If you have time available, you can add a suggested activity to
        your calendar.
      </p>
    </>
  ),
  todo: (
    <>
      <p>
        Select <strong>+</strong> beside a day to schedule a task. If you
        haven’t chosen a day yet, add it to the <strong>Backlog</strong>.
      </p>
      <p>
        Drag tasks between days or back to the backlog. Open a task to set a due
        date, add notes or make it repeat.
      </p>
    </>
  ),
  calendar: (
    <>
      <p>
        Drag across a time slot to create an event, or select{" "}
        <strong>New event</strong> to set the date, time and repeat schedule.
      </p>
      <p>
        Drag an event to reschedule it. When a suggestion appears, select{" "}
        <strong>Plan time</strong> to review it before saving.
      </p>
    </>
  ),
  finances: (
    <>
      <p>
        Start in <strong>Accounts</strong> to add a balance manually, connect a
        bank or import an Apple Card statement.
      </p>
      <p>
        Review transactions in <strong>Activity</strong>. In{" "}
        <strong>Budget</strong>, set monthly spending limits by category and
        compare them with what you’ve spent.
      </p>
      <Link href="/profile#plaid">Set up bank syncing</Link>
    </>
  ),
  health: (
    <>
      <p>
        Choose a date in <strong>Log</strong>, then select a meal, workout or
        health metric to record it. For meals, search for a food or choose a
        recent entry and adjust the serving size.
      </p>
      <p>
        Set daily goals in <strong>Targets</strong>. Open{" "}
        <strong>Trends</strong> to see how your results change over time.
      </p>
    </>
  ),
  career: (
    <>
      <p>
        Add your work history, projects and skills to the{" "}
        <strong>Experience Bank</strong>. Use <strong>Jobs</strong> to find
        matches and prepare a tailored résumé.
      </p>
      <p>
        <strong>Apply</strong> opens the employer’s site and marks the job as
        applied in <strong>Pipeline</strong>. You still need to submit the
        application on the employer’s site.
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <Link href="/profile#extension">Install the extension</Link>
        <Link href="/profile#gemini">Set up Gemini</Link>
      </div>
    </>
  ),
  ideas: (
    <>
      <p>
        Select <strong>New idea</strong> to save a title and description. Open
        the idea and choose <strong>Add step</strong> to break it into smaller
        actions.
      </p>
      <p>
        Use <strong>+ ToDo</strong> beside a step to turn it into a task. Drag
        cards to put your highest priorities first.
      </p>
    </>
  ),
  goals: (
    <>
      <p>
        Choose <strong>New goal</strong>, set a target and decide how often it
        repeats. Use a target of 1 for a simple check-off.
      </p>
      <p>
        Daily and weekly totals start over each period. Open a goal to review{" "}
        <strong>Progress history</strong> or update your current total.
      </p>
    </>
  ),
  games: (
    <>
      <p>
        Open a game to play in a new tab. Homebase marks it as played as soon as
        you open it.
      </p>
      <p>
        Use the checkbox to undo that mark or record a game you played
        elsewhere. The list resets each day.
      </p>
    </>
  ),
  profile: (
    <>
      <p>
        Use <strong>Appearance</strong> to change your theme. In{" "}
        <strong>Sections and dock</strong>, choose which sections appear and pin
        your favorites on mobile.
      </p>
      <p>
        Open <strong>Integrations</strong> for Chrome installation instructions,
        Gemini and Plaid keys, and Gmail setup. You can use Homebase without
        connecting these services.
      </p>
    </>
  ),
};

export function IntegrationsLink({ local = false }: { local?: boolean }) {
  const content = (
    <>
      <Plug size={16} aria-hidden />
      Integrations
      {local ? (
        <ArrowDown size={14} aria-hidden />
      ) : (
        <ChevronRight size={14} aria-hidden />
      )}
    </>
  );
  return local ? (
    <a href="#integrations" className="hb-integrations-link ml-auto">
      {content}
    </a>
  ) : (
    <Link href="/profile#integrations" className="hb-integrations-link">
      {content}
    </Link>
  );
}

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

  // A manual peek lasts only while this page is mounted. Keep the saved
  // first-visit preference intact when a returning user opens help.
  const temporaryKey = ["open-guide", userId, pageId];
  const { data: temporary = false } = useQuery<boolean>({
    queryKey: temporaryKey,
    queryFn: skipToken,
    gcTime: 0,
  });
  const list = query.data ?? [];
  const dismissed = list.includes(pageId);
  return {
    ready: Boolean(userId) && query.isSuccess,
    open: temporary || !dismissed,
    temporary,
    dismiss: () => {
      client.setQueryData(temporaryKey, false);
      if (!dismissed) update.mutate([...list, pageId]);
    },
    reopen: () => client.setQueryData(temporaryKey, true),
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
      onClick={reopen}
      aria-controls={"intro-" + pageId}
      aria-label={label}
      title={label}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-muted transition-colors hover:bg-ink/5 hover:text-ink ${className}`}
    >
      <HelpCircle size={16} aria-hidden="true" />
    </button>
  );
}

export function PageGuide({ userId, pageId }: Props) {
  const { ready, open, temporary, dismiss } = useDismissedGuides(
    userId,
    pageId,
  );
  const guide = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!temporary || !ready) return;
    const node = guide.current;
    node?.focus({ preventScroll: true });
    // Let the browser anchor the newly inserted content before scrolling.
    // Animating its height while scrolling would cancel the native scroll.
    const frame = requestAnimationFrame(() => {
      node?.scrollIntoView({
        behavior: reduced ? "instant" : "smooth",
        block: "start",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [temporary, ready, reduced]);

  return (
    <AnimatePresence initial={false}>
      {ready && open && (
        <motion.aside
          ref={guide}
          key={pageId}
          id={"intro-" + pageId}
          tabIndex={-1}
          aria-label="Page overview"
          className="hb-intro"
          initial={reduced ? false : { opacity: 0, y: -4 }}
          animate={{ height: "auto", opacity: 1, y: 0 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.21, ease: "easeOut" }}
          onKeyDown={(e) => {
            if (e.key === "Escape") dismiss();
          }}
        >
          <div className="hb-intro-body">
            <div className="min-w-0 space-y-1.5">{introductions[pageId]}</div>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss overview"
              className="hb-guide-close"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
