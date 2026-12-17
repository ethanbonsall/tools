export const frequencies = ["Daily", "Weekly", "One-time"] as const;
export const categories = ["Personal", "Financial"] as const;
export type Frequency = (typeof frequencies)[number];
export type Category = (typeof categories)[number];
export type Tracking = "Completion only" | "Checkboxes" | "Numeric progress";
export type Definition = {
  goal_title: string;
  description: string;
  category: Category;
  frequency: Frequency;
  tracking: Tracking;
  target_amount: number;
  unit: string;
};
export type Log = {
  event_id: string;
  goal_id: number;
  series: string | null;
  logged_on: string;
  frequency: Frequency;
  unit: string;
  slot: number | null;
  amount: number;
};
export type Goal = Definition & {
  id: number;
  series: string | null;
  logs: Log[];
  initial: number;
  initialDate: string | null;
};
export type GoalRow = Omit<
  Goal,
  "logs" | "initial" | "initialDate" | "tracking" | "target_amount"
> & {
  tracking: Tracking | null;
  target_amount: number | null;
  hit: boolean;
  date_hit: string | null;
  goal_num_val: number | null;
  curr_num_value: number | null;
};

export function canCheck(target: number) {
  return Number.isInteger(target) && target >= 1 && target <= 7;
}
export function trackingFor(target: number): Tracking {
  return target === 1
    ? "Completion only"
    : canCheck(target)
      ? "Checkboxes"
      : "Numeric progress";
}
export function controlFor(target: number) {
  return canCheck(target) ? "boxes" : target <= 1000 ? "slider" : "amount";
}
export function sliderStep(target: number, financial: boolean) {
  const precision = Math.max(
    financial ? 2 : 0,
    String(target).split(".")[1]?.length ?? 0,
  );
  return 1 / 10 ** precision;
}
export function normalizeGoal(row: GoalRow): Goal {
  const previous = Math.max(1, row.goal_num_val ?? 1);
  return {
    id: row.id,
    goal_title: row.goal_title,
    description: row.description ?? "",
    category: row.category ?? "Personal",
    frequency: row.frequency ?? "One-time",
    tracking:
      row.tracking ??
      (previous === 1
        ? "Completion only"
        : canCheck(previous)
          ? "Checkboxes"
          : "Numeric progress"),
    target_amount: row.target_amount ?? previous,
    unit: row.unit ?? "",
    series: row.series ?? null,
    initial: Math.max(row.hit ? previous : 0, row.curr_num_value ?? 0),
    initialDate: row.date_hit ?? null,
    logs: [],
  };
}

// ISO calendar dates are already in the device's time zone. Use UTC arithmetic
// only on those date parts, so Sunday boundaries never depend on DST.
export function period(frequency: Frequency, day: string) {
  if (frequency === "One-time") return "once";
  if (frequency === "Daily") return day;
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}
export function progress(goal: Goal, today: string) {
  const key = period(goal.frequency, today);
  const initial =
    goal.series === null && goal.frequency === "One-time" ? goal.initial : 0;
  const slots = new Set<number>();
  let scaled = Math.round(initial * 10000);
  // Preserve old 8–10 box histories and numeric balances when the target
  // crosses a control boundary. Only the first ten slots can exist in storage.
  function syncSlots() {
    const count = Math.min(10, Math.floor(scaled / 10000));
    // Preserve independent checkbox selections when adjusting the total.
    for (let i = 10; slots.size > count && i > 0; i--) slots.delete(i);
    for (let i = 1; slots.size < count && i <= 10; i++) slots.add(i);
  }
  syncSlots();
  for (const log of goal.logs) {
    if (
      log.series !== goal.series ||
      log.frequency !== goal.frequency ||
      period(log.frequency, log.logged_on) !== key
    )
      continue;
    if (log.slot === null) {
      scaled = Math.max(0, scaled + Math.round(log.amount * 10000));
      syncSlots();
    } else if (slots.has(log.slot) !== log.amount > 0) {
      if (log.amount > 0) slots.add(log.slot);
      else slots.delete(log.slot);
      scaled += log.amount * 10000;
    }
  }
  const current = scaled / 10000;
  // Reuse spare visible boxes for checked positions outside a reduced target.
  // Undo must still refer to the original event's slot.
  const slotIds = new Map<number, number>();
  if (canCheck(goal.target_amount)) {
    for (const original of [...slots]) {
      if (original <= goal.target_amount) continue;
      slots.delete(original);
      for (let visible = 1; visible <= goal.target_amount; visible++) {
        if (slots.has(visible)) continue;
        slots.add(visible);
        slotIds.set(visible, original);
        break;
      }
    }
  }
  const done = current >= goal.target_amount;
  return {
    current,
    slots,
    slotIds,
    done,
    percent: done ? 100 : Math.floor((current * 100) / goal.target_amount),
  };
}
export function newSeries(goal: Goal, next: Definition) {
  return goal.frequency !== next.frequency || goal.unit !== next.unit;
}
export function appendLog(goal: Goal, log: Log): Goal {
  return goal.logs.some((l) => l.event_id === log.event_id)
    ? goal
    : { ...goal, logs: [...goal.logs, log] };
}

// Store one underlying order so completing a goal never loses its position.
export function orderedGoals(items: Goal[], order: number[], day: string) {
  const rank = new Map(order.map((id, index) => [id, index]));
  return items
    .map((goal) => ({ goal, state: progress(goal, day) }))
    .sort(
      (a, b) =>
        Number(a.state.done) - Number(b.state.done) ||
        (rank.get(a.goal.id) ?? -1) - (rank.get(b.goal.id) ?? -1),
    );
}

export function moveGoal(
  items: Goal[],
  order: number[],
  group: number[],
  from: number,
  to: number,
) {
  const ids = items.filter((g) => g.id > 0).map((g) => g.id);
  const existing = new Set(ids);
  const ranked = new Set(order);
  const base = [
    ...ids.filter((id) => !ranked.has(id)),
    ...order.filter((id) => existing.has(id)),
  ];
  // Only fill slots from the visible group. Hidden and opposite-status cards stay put.
  const moved = group.slice();
  moved.splice(group.indexOf(to), 0, ...moved.splice(group.indexOf(from), 1));
  const slots = new Set(group);
  let next = 0;
  return base.map((id) => (slots.has(id) ? moved[next++] : id));
}
