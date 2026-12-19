import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, ListChecks } from "lucide-react";
import { Modal } from "./Modal";
import {
  activityId,
  suggestedAmount,
  type Signal,
} from "@/lib/progressMatches";
import { progress, period } from "@/lib/goals";
import type { useGoals } from "@/lib/useGoals";
import {
  addDaysISO,
  writeCalendarEvent,
  minutesToTime,
  timeToMinutes,
} from "@/lib/calendar";
import type { useEntries } from "@/lib/entries";

export function ProgressMatches({
  signals,
  goals,
  owner,
  today,
}: {
  signals: Signal[];
  goals: ReturnType<typeof useGoals>;
  owner: string;
  today: string;
}) {
  const [opened, setOpened] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const ids = useQuery({
    queryKey: ["home", owner, "signal-ids", signals.map((s) => [s.kind, s.id])],
    queryFn: () => Promise.all(signals.map((s) => activityId(owner, s))),
    enabled: signals.length > 0,
    staleTime: Infinity,
    gcTime: 0,
  });
  const used = new Set(
    goals.items.flatMap((g) => g.logs.map((l) => l.event_id)),
  );
  const matches = signals.flatMap((signal, i) => {
    const id = ids.data?.[i];
    if (!id || used.has(id) || skipped.includes(id)) return [];
    return goals.items.flatMap((goal) => {
      if (
        goal.id <= 0 ||
        period(goal.frequency, today) !== period(goal.frequency, signal.date)
      )
        return [];
      const amount = suggestedAmount(signal, goal);
      if (amount === null) return [];
      const state = progress(goal, today);
      if (state.done) return [];
      return [{ id, signal, goal, state, amount, key: id + "-" + goal.id }];
    });
  });
  const match = matches.find((m) => m.key === opened) ?? matches[0];
  if (!match || goals.query.isLoadingError || goals.query.isPending)
    return null;
  const { id, goal, signal, state, amount, key } = match;
  const saving = signal.kind === "paycheck";
  const max = Math.min(
    Number((goal.target_amount - state.current).toFixed(4)),
    saving ? signal.amount : amount,
  );
  const close = () => setOpened(null);
  return (
    <>
      <button className="hb-secondary" onClick={() => setOpened(key)}>
        <ListChecks size={16} />
        Review goal progress · {new Set(matches.map((m) => m.id)).size}
      </button>
      {opened === key && (
        <Modal title="Review goal progress" close={close}>
          <form
            className="hb-form"
            key={key}
            onSubmit={(e) => {
              e.preventDefault();
              const value = Number(new FormData(e.currentTarget).get("amount"));
              if (!(value > 0 && value <= max) || goals.save.isPending) return;
              goals.save.mutate({
                kind: "log",
                log: {
                  goal_id: goal.id,
                  event_id: id,
                  logged_on: signal.date,
                  frequency: goal.frequency,
                  series: goal.series,
                  unit: goal.unit,
                  slot: null,
                  amount: value,
                },
              });
              close();
            }}
          >
            <p>
              {saving
                ? "Possible paycheck"
                : signal.kind === "workout"
                  ? "Workout"
                  : "Completed ToDo"}{" "}
              · {signal.date}
            </p>
            <strong>
              {signal.label}
              {saving ? " · $" + signal.amount.toFixed(2) : ""}
            </strong>
            <label>
              Goal
              <select value={key} onChange={(e) => setOpened(e.target.value)}>
                {matches
                  .filter((m) => m.id === id)
                  .map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.goal.goal_title}
                    </option>
                  ))}
              </select>
            </label>
            <p>
              {state.current} of {goal.target_amount} {goal.unit}
            </p>
            <label>
              {saving ? "Amount you saved ($)" : "Progress to add"}
              <input
                name="amount"
                required
                type="number"
                min={saving ? 0.01 : Number.isInteger(max) ? 1 : 0.0001}
                step={saving ? 0.01 : Number.isInteger(max) ? 1 : 0.0001}
                max={max}
                defaultValue={saving ? "" : max}
              />
            </label>
            {saving && (
              <small>This only records progress. No money will move.</small>
            )}
            <footer className="hb-actions">
              <button
                type="button"
                className="hb-secondary"
                onClick={() => {
                  setSkipped((prev) => [...prev, id]);
                  close();
                }}
              >
                Skip for now
              </button>
              <button className="hb-primary" disabled={goals.save.isPending}>
                Approve progress
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}

type Interview = { id: string; company: string; role: string };
export function InterviewPlan({
  jobs,
  calendar,
  today,
}: {
  jobs: Interview[];
  calendar: ReturnType<typeof useEntries>;
  today: string;
}) {
  const [selected, setSelected] = useState("");
  const title = (j: Interview) => "Interview · " + j.company + " · " + j.role;
  const available = jobs.filter(
    (j) =>
      !calendar.items.some(
        (e) => e.day && e.day >= today && e.title === title(j),
      ),
  );
  const job = available.find((j) => j.id === selected);
  if (!available.length || !calendar.query.isSuccess) return null;
  const close = () => setSelected("");
  return (
    <>
      <button
        className="hb-secondary"
        onClick={() => setSelected(available[0].id)}
      >
        <CalendarPlus size={16} />
        Schedule interview
      </button>
      {job && (
        <Modal title="Schedule interview" close={close}>
          <form
            className="hb-form"
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              const day = String(values.get("day")),
                startTime = String(values.get("time"));
              const duration = Number(values.get("duration"));
              const end = timeToMinutes(startTime) + duration;
              if (calendar.save.isPending) return;
              calendar.save.mutate({
                item: writeCalendarEvent({
                  id: -Math.max(1, Math.round(e.timeStamp * 1000)),
                  title: title(job),
                  day,
                  startTime,
                  endTime: minutesToTime(end % 1440),
                  endDay: end >= 1440 ? addDaysISO(day, 1) : day,
                  notes: "",
                  location: "",
                  allDay: false,
                  color: "sky",
                }),
              });
              close();
            }}
          >
            <label>
              Application
              <select
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                {available.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.company} · {j.role}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Date
              <input name="day" type="date" min={today} required />
            </label>
            <label>
              Local start time
              <input name="time" type="time" required />
            </label>
            <label>
              Duration
              <select name="duration" defaultValue="30">
                {[15, 30, 45, 60, 90, 120].map((n) => (
                  <option key={n} value={n}>
                    {n} minutes
                  </option>
                ))}
              </select>
            </label>
            <button className="hb-primary" disabled={calendar.save.isPending}>
              Add to calendar
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
