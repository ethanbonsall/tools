import { HEALTH_CACHE_PREFIX } from "@/lib/appCache";
import type {
  DailyLog,
  Exercise,
  HealthProfile,
  Meal,
  MealItem,
  WeightGoal,
} from "@/lib/health";
import { addDays, endOfMonth, startOfMonth, toISODate } from "@/lib/health";
import { supabase } from "@/lib/supabaseClient";

export type HealthSnapshot = {
  userId: string;
  updatedAt: number;
  rangeStart: string;
  rangeEnd: string;
  profile: HealthProfile | null;
  logs: DailyLog[];
  meals: Meal[];
  mealItems: MealItem[];
  exercises: Exercise[];
  goals: WeightGoal[];
};

function healthKey(userId: string) {
  return `${HEALTH_CACHE_PREFIX}${userId}`;
}

/** Wide window used for login prefetch and default sync. */
export function defaultHealthRange(anchor = new Date()): {
  rangeStart: string;
  rangeEnd: string;
} {
  return {
    rangeStart: toISODate(addDays(anchor, -365)),
    rangeEnd: toISODate(addDays(endOfMonth(addDays(anchor, 60)), 14)),
  };
}

/** Range needed for the health calendar cursor (matches page load). */
export function healthRangeForCursor(calCursor: Date): {
  rangeStart: string;
  rangeEnd: string;
} {
  const trendStart = toISODate(addDays(new Date(), -90));
  const calStart = toISODate(addDays(startOfMonth(calCursor), -7));
  return {
    rangeStart: trendStart < calStart ? trendStart : calStart,
    rangeEnd: toISODate(addDays(endOfMonth(calCursor), 14)),
  };
}

export function readHealthCache(userId: string): HealthSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(healthKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HealthSnapshot;
    if (!parsed || parsed.userId !== userId) return null;
    return {
      ...parsed,
      profile: parsed.profile ?? null,
      logs: parsed.logs ?? [],
      meals: parsed.meals ?? [],
      mealItems: parsed.mealItems ?? [],
      exercises: parsed.exercises ?? [],
      goals: parsed.goals ?? [],
    };
  } catch {
    return null;
  }
}

export function writeHealthCache(snap: HealthSnapshot) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      healthKey(snap.userId),
      JSON.stringify({ ...snap, updatedAt: Date.now() })
    );
  } catch {
    /* quota / private mode */
  }
}

export function emptyHealthSnapshot(userId: string): HealthSnapshot {
  const { rangeStart, rangeEnd } = defaultHealthRange();
  return {
    userId,
    updatedAt: 0,
    rangeStart,
    rangeEnd,
    profile: null,
    logs: [],
    meals: [],
    mealItems: [],
    exercises: [],
    goals: [],
  };
}

export function cacheCoversRange(
  snap: HealthSnapshot | null,
  rangeStart: string,
  rangeEnd: string
): boolean {
  if (!snap) return false;
  return snap.rangeStart <= rangeStart && snap.rangeEnd >= rangeEnd;
}

export async function fetchHealthSnapshot(
  userId: string,
  rangeStart: string,
  rangeEnd: string
): Promise<HealthSnapshot> {
  const [p, l, g] = await Promise.all([
    supabase
      .from("health_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("health_daily_logs")
      .select("*")
      .eq("user_id", userId)
      .gte("log_date", rangeStart)
      .lte("log_date", rangeEnd)
      .order("log_date"),
    supabase
      .from("health_weight_goals")
      .select("*")
      .eq("user_id", userId)
      .order("target_date"),
  ]);

  if (p.error) throw p.error;
  if (l.error) throw l.error;
  if (g.error) throw g.error;

  const logRows = (l.data ?? []) as DailyLog[];
  const logIds = logRows.map((row) => row.id);

  let mealRows: Meal[] = [];
  let exerciseRows: Exercise[] = [];
  let mealItemRows: MealItem[] = [];

  if (logIds.length > 0) {
    const [m, ex] = await Promise.all([
      supabase.from("health_meals").select("*").in("daily_log_id", logIds),
      supabase.from("health_exercises").select("*").in("daily_log_id", logIds),
    ]);
    if (m.error) throw m.error;
    if (ex.error) throw ex.error;
    mealRows = (m.data ?? []) as Meal[];
    exerciseRows = (ex.data ?? []) as Exercise[];

    const mealIds = mealRows.map((row) => row.id);
    if (mealIds.length > 0) {
      const items = await supabase
        .from("health_meal_items")
        .select("id, meal_id, description, sort_order")
        .in("meal_id", mealIds)
        .order("sort_order");
      if (items.error) throw items.error;
      mealItemRows = (items.data ?? []) as MealItem[];
    }
  }

  return {
    userId,
    updatedAt: Date.now(),
    rangeStart,
    rangeEnd,
    profile: (p.data as HealthProfile) ?? null,
    logs: logRows,
    meals: mealRows,
    mealItems: mealItemRows,
    exercises: exerciseRows,
    goals: (g.data ?? []) as WeightGoal[],
  };
}

export async function syncHealthFromServer(
  userId: string,
  opts?: { rangeStart?: string; rangeEnd?: string; cached?: HealthSnapshot | null }
): Promise<HealthSnapshot> {
  const defaults = defaultHealthRange();
  const cached = opts?.cached ?? readHealthCache(userId);
  const rangeStart =
    opts?.rangeStart ??
    (cached ? (cached.rangeStart < defaults.rangeStart ? cached.rangeStart : defaults.rangeStart) : defaults.rangeStart);
  const rangeEnd =
    opts?.rangeEnd ??
    (cached ? (cached.rangeEnd > defaults.rangeEnd ? cached.rangeEnd : defaults.rangeEnd) : defaults.rangeEnd);

  const snap = await fetchHealthSnapshot(userId, rangeStart, rangeEnd);
  writeHealthCache(snap);
  return snap;
}

export function patchHealthCache(
  userId: string,
  patch: Partial<
    Pick<
      HealthSnapshot,
      | "profile"
      | "logs"
      | "meals"
      | "mealItems"
      | "exercises"
      | "goals"
      | "rangeStart"
      | "rangeEnd"
    >
  >
) {
  const prev = readHealthCache(userId) ?? emptyHealthSnapshot(userId);
  const next: HealthSnapshot = {
    ...prev,
    userId,
    updatedAt: Date.now(),
  };
  if ("profile" in patch) next.profile = patch.profile ?? null;
  if (patch.logs) next.logs = patch.logs;
  if (patch.meals) next.meals = patch.meals;
  if (patch.mealItems) next.mealItems = patch.mealItems;
  if (patch.exercises) next.exercises = patch.exercises;
  if (patch.goals) next.goals = patch.goals;
  if (patch.rangeStart) next.rangeStart = patch.rangeStart;
  if (patch.rangeEnd) next.rangeEnd = patch.rangeEnd;
  writeHealthCache(next);
}
