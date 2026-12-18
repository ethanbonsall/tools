import type { DailyLog, Exercise, Meal, MealItem } from "./health";

export type Rating = "Mood" | "Energy";
export type Entry =
  | { kind: Rating | "Sleep" | "Weight"; value: number | null }
  | { kind: "Notes"; value: string | null }
  | {
      kind: "Exercise";
      exercise: Omit<Exercise, "daily_log_id">;
      remove?: boolean;
    }
  | {
      kind: "Food";
      meal: Omit<Meal, "daily_log_id" | "energy">;
      remove?: boolean;
    };

export function dailyFields(entry: Entry) {
  switch (entry.kind) {
    // Legacy logs contain three readings. Only an explicit energy edit replaces them.
    case "Energy":
      return {
        energy_morning: null,
        energy_midday: entry.value,
        energy_night: null,
      };
    case "Mood":
      return {
        mood_overall: entry.value,
        ...(entry.value === null
          ? { mood_morning: null, mood_midday: null, mood_night: null }
          : {}),
      };
    case "Sleep":
      return { sleep_hours: entry.value === null ? null : entry.value / 60 };
    case "Weight":
      return { weight: entry.value };
    case "Notes":
      return { activity: entry.value };
    default:
      return {};
  }
}

export function foodText(meal: Meal, items: MealItem[]) {
  return (
    meal.description?.trim() ||
    items
      .filter((i) => i.meal_id === meal.id)
      .map((i) => i.description)
      .join("\n")
  );
}

export function dayView(
  date: string,
  log: DailyLog | undefined,
  meals: Meal[],
  exercises: Exercise[],
  changes: Entry[],
) {
  const day: DailyLog = log
    ? { ...log }
    : {
        id: -1,
        log_date: date,
        energy_morning: null,
        energy_midday: null,
        energy_night: null,
        mood_overall: null,
        mood_morning: null,
        mood_midday: null,
        mood_night: null,
        sleep_hours: null,
        weight: null,
        activity: null,
      };
  let food = meals.filter((m) => m.daily_log_id === day.id);
  let activity = exercises.filter((e) => e.daily_log_id === day.id);
  for (const entry of changes) {
    Object.assign(day, dailyFields(entry));
    if (entry.kind === "Food") {
      food = food.filter((m) => m.meal_type !== entry.meal.meal_type);
      if (!entry.remove)
        food.push({ ...entry.meal, energy: null, daily_log_id: day.id });
    }
    if (entry.kind === "Exercise") {
      // During reconciliation the server row can arrive before the pending
      // insert leaves the mutation cache. Show that activity only once.
      if (
        entry.exercise.id < 0 &&
        activity.some(
          (e) =>
            e.id > 0 &&
            e.sort_order === entry.exercise.sort_order &&
            e.activity_type === entry.exercise.activity_type &&
            e.duration_minutes === entry.exercise.duration_minutes,
        )
      )
        continue;
      activity = activity.filter((e) => e.id !== entry.exercise.id);
      if (!entry.remove)
        activity.push({ ...entry.exercise, daily_log_id: day.id });
    }
  }
  return {
    day,
    food,
    activity: activity.sort((a, b) => a.sort_order - b.sort_order),
  };
}
