import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CalendarPlus, Shuffle } from "lucide-react";
import { useOptionalAuth } from "@/lib/auth";
import { useWorkspace, dateKey } from "@/lib/workspace";
import { useTasks } from "@/lib/todoCache";
import { useEntries } from "@/lib/entries";
import { readIdea } from "@/lib/ideas";
import { useGoals } from "@/lib/useGoals";
import { progress } from "@/lib/goals";
import { focusPlan } from "@/lib/focusPlan";
import {
  formatShortTime,
  minutesToTime,
  type CalendarEvent,
} from "@/lib/calendar";

export function usePlanningSources() {
  const { userId } = useOptionalAuth();
  const { hidden } = useWorkspace();
  const tasks = useTasks(hidden.includes("todo") ? null : userId);
  const ideas = useEntries("ideas", !hidden.includes("ideas"));
  const goals = useGoals(!hidden.includes("goals"));
  return { tasks, ideas, goals, hidden };
}

type Props = {
  sources: ReturnType<typeof usePlanningSources>;
  events: CalendarEvent[];
  now: Date;
  onAdd: (event: CalendarEvent) => void;
  saving?: boolean;
  review?: boolean;
  ready?: boolean;
};

export function FocusPlan({
  sources,
  events,
  now,
  onAdd,
  saving,
  review,
  ready = true,
}: Props) {
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();
  const { tasks, goals, ideas, hidden } = sources;
  const today = dateKey(now);
  const plan = ready
    ? focusPlan({
        today,
        minute: now.getHours() * 60 + now.getMinutes(),
        events,
        tasks: hidden.includes("todo") ? [] : (tasks.query.data?.todos ?? []),
        ideas: hidden.includes("ideas") ? [] : ideas.items.map(readIdea),
        goals: hidden.includes("goals")
          ? []
          : goals.items
              .filter(
                (g) => g.category === "Personal" && !progress(g, today).done,
              )
              .map((g) => g.goal_title),
      })
    : null;
  const visible = Boolean(ready && plan && !hidden.includes("calendar"));
  const choice = plan ? plan.choices[index % plan.choices.length] : null;
  const startTime = plan ? minutesToTime(plan.start) : "";
  const endTime = plan ? minutesToTime(plan.end) : "";
  return (
    <AnimatePresence initial={false}>
      {visible && plan && choice && (
        <motion.div
          key="focus-plan"
          className="hb-focus-wrap"
          initial={reduced ? false : { height: 0, opacity: 0, marginBottom: 0 }}
          animate={{ height: "auto", opacity: 1, marginBottom: 16 }}
          exit={reduced ? undefined : { height: 0, opacity: 0, marginBottom: 0 }}
          transition={{ duration: reduced ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
        >
          <aside className="hb-focus" aria-label="Suggested calendar block">
            <div aria-live="polite">
              <small>
                Free today · {formatShortTime(startTime)} –{" "}
                {formatShortTime(endTime)}
              </small>
              <div>
                <strong>{choice.title}</strong>
                <span>{choice.source}</span>
              </div>
            </div>
            {plan.choices.length > 1 && (
              <button
                className="hb-secondary"
                disabled={saving}
                onClick={() => setIndex((i) => i + 1)}
                aria-label="Show another suggestion"
                title="Show another suggestion"
              >
                <Shuffle size={16} />
              </button>
            )}
            <button
              className="hb-primary"
              disabled={saving}
              onClick={() =>
                onAdd({
                  id: -Date.now(),
                  day: today,
                  endDay: today,
                  title: choice.title,
                  startTime,
                  endTime,
                  color: "indigo",
                  notes: "",
                  location: "",
                  allDay: false,
                })
              }
            >
              <CalendarPlus size={16} />
              <span>{review ? "Plan time" : "Add to calendar"}</span>
            </button>
          </aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function CalendarSuggestion({
  events,
  onAdd,
  ready = true,
}: Pick<Props, "events" | "onAdd" | "ready">) {
  const sources = usePlanningSources();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  return (
    <FocusPlan
      sources={sources}
      events={events}
      now={now}
      onAdd={onAdd}
      ready={ready}
      review
    />
  );
}
