import type { Goal } from "./goals";
import type { LedgerEntry } from "./financeView";
import type { TodoRow } from "./todoCache";
import type { Exercise } from "./health";

export type Signal = {
  id: string;
  kind: "workout" | "paycheck" | "task";
  label: string;
  amount: number;
  date: string;
};

export function activitySignals(
  today: string,
  tasks: TodoRow[],
  workouts: Exercise[],
  ledger: LedgerEntry[],
): Signal[] {
  const out: Signal[] = [];
  for (const t of tasks)
    if (t.id > 0 && t.completed && t.task_date === today)
      out.push({
        kind: "task",
        id: "task-" + t.id,
        label: t.title,
        date: today,
        amount: 1,
      });
  for (const e of workouts)
    if (e.id > 0)
      out.push({
        kind: "workout",
        id: "workout-" + e.id,
        label: e.activity_type || "Workout",
        date: today,
        amount: e.duration_minutes ?? 0,
      });
  for (const tx of ledger) {
    if (
      tx.source !== "plaid" ||
      tx.pending ||
      tx.isPayment ||
      !tx.isIncome ||
      tx.currency !== "USD" ||
      tx.amount <= 0 ||
      tx.date > today ||
      !/\b(payroll|paycheck|salary|wages)\b/i.test(
        (tx.name + " " + tx.category).replace(/_/g, " "),
      )
    )
      continue;
    const age = Date.parse(today) - Date.parse(tx.date);
    if (!(age >= 0 && age < 7 * 86400000)) continue;
    out.push({
      kind: "paycheck",
      id: JSON.stringify([tx.account, tx.name, tx.date, tx.amount]),
      label: tx.name,
      date: tx.date,
      amount: tx.amount,
    });
  }
  return out;
}

const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
export function suggestedAmount(s: Signal, g: Goal) {
  const title = g.goal_title.toLowerCase();
  const unit = g.unit.toLowerCase().trim();
  if (s.kind === "paycheck")
    return g.category === "Financial" &&
      /\b(save|saving|savings|emergency fund|rainy day|down payment)\b/.test(
        title,
      ) &&
      /^(usd|dollars?|\$)?$/.test(unit)
      ? 0
      : null;
  if (g.category !== "Personal") return null;
  if (s.kind === "task") {
    const keywords = words(title).filter(
      (w) =>
        w.length >= 3 &&
        !/^(the|and|for|every|day|daily|weekly|with|this|week|times|per|minutes|hours|more)$/.test(
          w,
        ),
    );
    if (!keywords.some((w) => words(s.label).includes(w))) return null;
    return /^(minutes?|mins?|hours?|hrs?|miles?|km|pages?|lbs?|kg)$/.test(unit)
      ? null
      : 1;
  }
  const activity = s.label.trim().toLowerCase();
  if (
    !/\b(workouts?|exercise|fitness|gym|training|active minutes)\b/.test(
      title + " " + unit,
    ) &&
    !(activity && title.includes(activity))
  )
    return null;
  if (/^(minutes?|mins?)$/.test(unit)) return s.amount > 0 ? s.amount : null;
  if (/^(hours?|hrs?)$/.test(unit))
    return s.amount > 0 ? Number((s.amount / 60).toFixed(4)) : null;
  return /^(workouts?|sessions?|times?|days?|classes|runs?|visits?|reps|count)?$/.test(
    unit,
  )
    ? 1
    : null;
}

// One approval per source activity. The existing unique event_id prevents
// double credits even if two devices approve simultaneously.
export async function activityId(owner: string, signal: Signal) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify([owner, signal.kind, signal.id])),
    ),
  );
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
