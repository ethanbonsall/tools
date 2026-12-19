import type { CalendarEvent } from "./calendar";
import type { TodoRow } from "./todoCache";
import type { Idea } from "./ideas";

type Candidate = { title: string; source: string };
type PlanInput = {
  today: string;
  minute: number;
  events: CalendarEvent[];
  tasks: TodoRow[];
  ideas: Idea[];
  goals: string[];
};

// Work in calendar wall time, including overnight events and expanded recurrences.
export function focusPlan({
  today,
  minute,
  events,
  tasks,
  ideas,
  goals,
}: PlanInput) {
  const key = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
  const clock = (time: string) =>
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const booked = new Set<string>();
  let start = Math.max(9 * 60, Math.ceil((minute + 5) / 15) * 15);
  const busy = events
    .filter((e) => e.day <= today && (e.endDay || e.day) >= today)
    .map((e) => {
      booked.add(key(e.title));
      return {
        from: e.allDay || e.day < today ? 0 : clock(e.startTime),
        to: e.allDay || (e.endDay || e.day) > today ? 1440 : clock(e.endTime),
      };
    })
    .sort((a, b) => a.from - b.from);
  for (const { from, to } of busy) {
    if (start + 30 <= from) break;
    if (start < to) start = Math.ceil(to / 15) * 15;
  }
  if (start + 30 > 20 * 60) return null;
  const candidates: Candidate[] = [];
  const backlog: Candidate[] = [];
  for (const task of tasks
    .filter((t) => !t.completed && (!t.task_date || t.task_date <= today))
    .sort(
      (a, b) =>
        (a.due_date || "9999").localeCompare(b.due_date || "9999") ||
        a.priority - b.priority,
    )) {
    const due = task.due_date && task.due_date <= today;
    (due || task.task_date ? candidates : backlog).push({
      title: task.title,
      source: due
        ? task.due_date === today
          ? "Due today"
          : "Overdue"
        : task.task_date
          ? "ToDo"
          : "Backlog",
    });
  }
  for (const idea of ideas) {
    const step = idea.steps.find((s) => !s.done);
    if (idea.status !== "Done" && step)
      candidates.push({ title: step.title, source: idea.title });
  }
  candidates.push(
    ...goals.map((title) => ({ title, source: "Goal" })),
    ...backlog,
  );
  const unique = new Set<string>();
  const choices = candidates.filter((c) => {
    const id = key(c.title);
    if (!id || booked.has(id) || unique.has(id)) return false;
    unique.add(id);
    return true;
  });
  return choices.length ? { start, end: start + 30, choices } : null;
}
