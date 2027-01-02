import {
  brandId,
  itemDisplayName,
  itemMacros,
  itemSubtitle,
  parseMealItems,
  recentMeals,
  type Food,
} from "@/lib/foods";
import { lookupBrands } from "@/components/health/FoodPicker";
import { supabase } from "@/lib/supabaseClient";
import Head from "next/head";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  SlidersHorizontal,
  Moon,
  Smile,
  Zap,
  Scale,
  Dumbbell,
  Coffee,
  Sun,
  Sunset,
  Apple,
  Eye,
  EyeOff,
} from "lucide-react";
import { GuideButton, PageGuide } from "@/components/homebase/PageGuide";
import { useRequireAuth } from "@/lib/auth";
import { useToday } from "@/lib/useToday";
import { useWorkspace } from "@/lib/workspace";
import {
  fetchHealthSnapshot,
  healthRangeForCursor,
  emptyHealthSnapshot,
} from "@/lib/healthCache";
import {
  addDays,
  formatDuration,
  logOverallMood,
  logOverallEnergy,
  parseISODate,
  toISODate,
  weekGrid,
  monthGrid,
  isWeightGoalHit,
  type HealthProfile,
  type GoalType,
  type MealType,
} from "@/lib/health";
import { dayView, foodText } from "@/lib/healthEntry";
import { useHealthEntry } from "@/lib/useHealthEntry";
import {
  HealthSkeleton,
  Skeleton,
  SkeletonCrossfade,
} from "@/components/tools/Skeleton";
import SettingsPanel, {
  type HealthTargets,
} from "@/components/health/SettingsPanel";
import DayLogForm, {
  type Editor,
  meals as mealNames,
  commonActivities,
  ratings,
} from "@/components/health/DayLogForm";
import s from "@/styles/health.module.css";
import shared from "@/styles/ideas.module.css";

const DashboardPanel = dynamic(
  () => import("@/components/health/DashboardPanel"),
  {
    loading: () => (
      <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading trends">
        {[0, 1].map((i) => (
          <div key={i} className="panel space-y-3 p-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-44 w-full" />
          </div>
        ))}
      </div>
    ),
  },
);
const CalendarPanel = dynamic(
  () => import("@/components/health/CalendarPanel"),
  {
    loading: () => (
      <div className="panel space-y-3 p-5" aria-busy="true" aria-label="Loading calendar">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-8 w-36" />
        </div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      </div>
    ),
  },
);
const types = Object.keys(mealNames) as MealType[];
const mealIcons = {
  breakfast: Coffee,
  lunch: Sun,
  dinner: Sunset,
  snack: Apple,
};
function grouped<T>(rows: T[], key: (row: T) => number) {
  const map = new Map<number, T[]>();
  for (const row of rows) {
    const id = key(row);
    const list = map.get(id) ?? [];
    list.push(row);
    map.set(id, list);
  }
  return map;
}

function DayNotes({
  initialNotes,
  onSave,
}: {
  initialNotes: string;
  onSave: (text: string) => void;
}) {
  const [text, setText] = useState(initialNotes);
  const { healthNotesVisible = true, update: updateWorkspace } = useWorkspace();
  const visible = healthNotesVisible;
  const lastSavedRef = useRef(initialNotes);
  const latestTextRef = useRef(initialNotes);
  const timerRef = useRef<number | null>(null);
  const onSaveRef = useRef(onSave);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        const clean = latestTextRef.current.trimEnd();
        if (clean !== lastSavedRef.current.trimEnd()) {
          lastSavedRef.current = clean;
          onSaveRef.current(clean);
        }
      }
    };
  }, []);

  function commit(val: string) {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const clean = val.trimEnd();
    if (clean === lastSavedRef.current.trimEnd()) return;
    lastSavedRef.current = clean;
    onSaveRef.current(clean);
  }

  return (
    <section className={"panel " + s.section + " " + s.notesSection}>
      <div className={s.row}>
        <h2>Notes</h2>
        <button
          type="button"
          className={s.eyeBtn}
          aria-label={visible ? "Hide note" : "Show note"}
          onClick={() => updateWorkspace({ healthNotesVisible: !visible })}
        >
          {visible ? <Eye size={16} /> : <EyeOff size={16} />}
        </button>
      </div>
      {visible ? (
        <textarea
          className={s.notesInput}
          aria-label="Notes about the day"
          placeholder="Notes about your day…"
          maxLength={4000}
          value={text}
          onChange={(e) => {
            const val = e.target.value;
            latestTextRef.current = val;
            setText(val);
            if (timerRef.current !== null) window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => commit(val), 750);
          }}
          onBlur={() => commit(text)}
        />
      ) : (
        <div className={s.notesHidden} aria-hidden="true" />
      )}
    </section>
  );
}
export default function HealthPage() {
  const { userId } = useRequireAuth();
  const today = useToday();
  const [selected, select] = useState<string | null>(null);
  const date = selected ?? today;
  const [tab, setTab] = useState<"Log" | "Trends" | "Calendar">("Log");
  const [editor, edit] = useState<Editor | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [calView, setCalView] = useState<"week" | "month">("month");
  const [calCursor, setCalCursor] = useState(() => new Date());
  const cursor = tab === "Calendar" ? calCursor : parseISODate(date);
  const client = useQueryClient();
  const { rangeStart, rangeEnd } = healthRangeForCursor(cursor);
  const health = useQuery({
    queryKey: ["health", userId, rangeStart, rangeEnd],
    enabled: !!userId,
    queryFn: () => fetchHealthSnapshot(userId!, rangeStart, rangeEnd),
  });
  const { profile, goals, logs, meals, mealItems, exercises } =
    health.data ?? emptyHealthSnapshot("");
  const { pending, save } = useHealthEntry(userId, profile, goals);
  const baseProfile: HealthProfile = profile ?? {
    user_id: userId ?? "",
    goal_type: "maintain",
    current_weight: null,
    calories_goal: null,
    protein_goal: null,
    carbs_goal: null,
    fat_goal: null,
    onboarded_at: null,
    last_checkin_prompt_date: null,
  };
  async function refreshHealth() {
    await client.invalidateQueries({ queryKey: ["health", userId] });
  }
  async function saveSettings(payload: HealthTargets) {
    if (!userId) return;
    const nextProfile = {
      ...baseProfile,
      onboarded_at: baseProfile.onboarded_at ?? new Date().toISOString(),
      ...payload.profile,
      user_id: userId,
    };
    const { error } = await supabase
      .from("health_profiles")
      .upsert(nextProfile);
    if (error) throw error;

    const goalType = (payload.profile.goal_type ??
      baseProfile.goal_type) as GoalType;
    const weight =
      payload.profile.current_weight != null
        ? Number(payload.profile.current_weight)
        : baseProfile.current_weight != null
          ? Number(baseProfile.current_weight)
          : null;

    for (const g of payload.goals) {
      if (g.remove && g.existingId) {
        const { error: delErr } = await supabase
          .from("health_weight_goals")
          .delete()
          .eq("id", g.existingId)
          .eq("user_id", userId);
        if (delErr) throw delErr;
        continue;
      }
      if (g.remove) continue;
      if (!g.target_weight || !g.target_date) continue;

      const target = Number(g.target_weight);
      const existing = g.existingId
        ? goals.find((row) => row.id === g.existingId)
        : undefined;
      const hit =
        existing?.hit ||
        (weight != null && isWeightGoalHit(goalType, weight, target));

      const row = {
        user_id: userId,
        target_weight: target,
        target_date: g.target_date,
        reward: g.reward.trim() || null,
        hit,
      };

      if (g.existingId) {
        const { error: upErr } = await supabase
          .from("health_weight_goals")
          .update(row)
          .eq("id", g.existingId)
          .eq("user_id", userId);
        if (upErr) throw upErr;
      } else {
        const { error: insErr } = await supabase
          .from("health_weight_goals")
          .insert(row);
        if (insErr) throw insErr;
      }
    }
    if (payload.deadline)
      await supabase
        .from("health_events")
        .insert({ ...payload.deadline, user_id: userId, is_deadline: true })
        .throwOnError();
    await refreshHealth();
  }

  const changes = pending.filter((c) => c.date === date).map((c) => c.entry);
  const current = dayView(
    date,
    logs.find((l) => l.log_date === date),
    meals,
    exercises,
    changes,
  );
  const { day, food, activity } = current;
  const mealTextByType = new Map(
    food.map((m) => [m.meal_type, foodText(m, mealItems)]),
  );
  const allFoodLines = [...mealTextByType.values()].flatMap((t) =>
    t ? t.split("\n") : [],
  );
  const hasServingLines = allFoodLines.some((line) => line.includes(" × "));
  const catalogQuery = useQuery({
    queryKey: ["food-catalog", "fndds-2024"],
    enabled: hasServingLines,
    queryFn: async ({ signal }) => {
      const r = await fetch("/foods-fndds-2024.json", { signal });
      if (!r.ok) throw Error("Food catalog unavailable");
      return (await r.json()) as Food[];
    },
    staleTime: Infinity,
  });
  const brandIds = [
    ...new Set(allFoodLines.map(brandId).filter((id): id is number => !!id)),
  ]
    .slice(0, 100)
    .sort((a, b) => a - b);
  const brandQuery = useQuery({
    queryKey: ["health-food-products", brandIds],
    enabled: brandIds.length > 0,
    queryFn: ({ signal }) => lookupBrands({ ids: brandIds }, signal),
    staleTime: Infinity,
    retry: 1,
  });
  const knownFoods: Food[] = [
    ...(catalogQuery.data ?? []),
    ...(brandQuery.data ?? []),
  ];

  if (health.isLoadingError)
    return (
      <main className="hb-page">
        <button className="hb-secondary" onClick={() => health.refetch()}>
          Retry loading health
        </button>
      </main>
    );
  const energy = logOverallEnergy(day),
    mood = logOverallMood(day);
  const tiles = [
    {
      kind: "Mood",
      icon: Smile,
      value: mood == null ? null : ratings.Mood[Math.round(mood) - 1],
      extra: mood == null ? null : mood + "/5",
    },
    {
      kind: "Energy",
      icon: Zap,
      value: energy == null ? null : ratings.Energy[Math.round(energy) - 1],
      extra: energy == null ? null : energy + "/5",
    },
    {
      kind: "Sleep",
      icon: Moon,
      value:
        day.sleep_hours == null
          ? null
          : formatDuration(Math.round(day.sleep_hours * 60)),
    },
    { kind: "Weight", icon: Scale, value: day.weight },
  ] as const;
  function choose(iso: string) {
    select(iso === today ? null : iso);
    setTab("Log");
  }
  const total = (key: "calories" | "protein" | "carbs" | "fat") =>
    food.some((m) => m[key] != null)
      ? Number(food.reduce((sum, m) => sum + Number(m[key] ?? 0), 0).toFixed(1))
      : null;
  const minutes = activity.reduce(
    (sum, e) => sum + Number(e.duration_minutes ?? 0),
    0,
  );
  return (
    <SkeletonCrossfade
      loading={health.isPending}
      skeleton={<HealthSkeleton />}
    >
      {!health.isPending && (
    <main className={"hb-page hb-health " + s.page}>
      <Head>
        <title>Health · Homebase</title>
      </Head>
      <header className="hb-title">
        <h1>Health</h1>
        <button className="hb-secondary" onClick={() => setShowSettings(true)}>
          <SlidersHorizontal />
          Targets
        </button>
      </header>
      <PageGuide userId={userId} pageId="health" />
      <div className={shared.filters} role="group" aria-label="Health views">
        {(["Log", "Trends", "Calendar"] as const).map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              if (t === "Calendar") setCalCursor(parseISODate(date));
              setTab(t);
            }}
          >
            {t}
            {tab === t && (
              <motion.span layoutId="health-tab" className={shared.underline} />
            )}
          </button>
        ))}
      </div>
      {tab === "Log" ? (
        <>
          <div className={s.dateBar}>
            <button
              className="hb-icon"
              aria-label="Previous day"
              onClick={() => choose(toISODate(addDays(cursor, -1)))}
            >
              <ChevronLeft />
            </button>
            <button
              onClick={() => {
                setCalCursor(cursor);
                setTab("Calendar");
              }}
            >
              {date === today ? "Today · " : ""}
              {cursor.toLocaleDateString(undefined, {
                weekday: "short",
                month: "short",
                day: "numeric",
                ...(cursor.getFullYear() !== new Date().getFullYear()
                  ? { year: "numeric" }
                  : {}),
              })}
            </button>
            <button
              className="hb-icon"
              aria-label="Next day"
              onClick={() => choose(toISODate(addDays(cursor, 1)))}
            >
              <ChevronRight />
            </button>
            {date !== today && (
              <button className={s.today} onClick={() => choose(today)}>
                Today
              </button>
            )}
          </div>
          <section className={s.metrics} aria-label="Daily check-in">
            {tiles.map(({ kind, icon: Icon, value, ...rest }) => (
              <button
                key={kind}
                className={"panel " + s.metric}
                onClick={() => edit({ kind })}
              >
                <span>
                  <Icon />
                  {kind}
                  {value == null ? <Plus /> : <ChevronRight />}
                </span>
                <strong data-empty={value == null}>
                  {value ?? "Log " + kind.toLowerCase()}
                  {"extra" in rest && rest.extra && <small>{rest.extra}</small>}
                </strong>
              </button>
            ))}
          </section>
          <div className={s.columns}>
            <section className={"panel " + s.section}>
              <div className={s.row}>
                <h2>Meals</h2>
                <span>
                  {total("calories")?.toLocaleString() ?? "—"}
                  {profile?.calories_goal
                    ? " / " + profile.calories_goal.toLocaleString()
                    : ""}{" "}
                  kcal
                </span>
              </div>
              {types.map((type) => {
                const m = food.find((meal) => meal.meal_type === type);
                const Icon = mealIcons[type];
                const rawText = m ? (mealTextByType.get(type) ?? "") : "";
                const items = m
                  ? parseMealItems({ ...m, description: rawText }, knownFoods)
                  : [];
                if (!m || (!items.length && m.calories == null)) {
                  return (
                    <button
                      className={s.row}
                      key={type}
                      onClick={() => edit({ kind: "Food", type, itemIndex: null })}
                    >
                      <Icon />
                      <span>{mealNames[type]}</span>
                      <Plus />
                    </button>
                  );
                }
                return (
                  <div className={s.mealGroup} key={type}>
                    <div className={s.mealHeader}>
                      <Icon />
                      <span className={s.mealHeaderName}>{mealNames[type]}</span>
                      {m.calories != null && (
                        <span className={s.mealHeaderKcal}>
                          {m.calories} kcal
                        </span>
                      )}
                      <button
                        type="button"
                        className={s.mealAddBtn}
                        aria-label={"Add to " + mealNames[type]}
                        onClick={() =>
                          edit({ kind: "Food", type, itemIndex: null })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                    <div className={s.mealItemList}>
                      {items.length > 0 ? (
                        items.map((item, idx) => {
                          const kcal = itemMacros(item)[0];
                          const sub = itemSubtitle(item);
                          return (
                            <button
                              type="button"
                              key={item.id}
                              className={s.mealItemBtn}
                              onClick={() =>
                                edit({ kind: "Food", type, itemIndex: idx })
                              }
                            >
                              <span className={s.mealItemInfo}>
                                <span className={s.mealItemName}>
                                  {itemDisplayName(item)}
                                </span>
                                {sub && (
                                  <span className={s.mealItemSub}>{sub}</span>
                                )}
                              </span>
                              {kcal != null && (
                                <span className={s.mealItemKcal}>
                                  {kcal} kcal
                                </span>
                              )}
                              <ChevronRight size={15} />
                            </button>
                          );
                        })
                      ) : (
                        <button
                          type="button"
                          className={s.mealItemBtn}
                          onClick={() =>
                            edit({ kind: "Food", type, itemIndex: null })
                          }
                        >
                          <span className={s.mealItemInfo}>
                            <span className={s.mealItemName}>
                              Logged totals
                            </span>
                          </span>
                          <ChevronRight size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {food.some(
                (m) => m.protein != null || m.carbs != null || m.fat != null,
              ) && (
                <div className={s.nutrients}>
                  {(["protein", "carbs", "fat"] as const).map((k) => (
                    <span key={k}>
                      {k}
                      <b>{total(k) == null ? "—" : total(k) + "g"}</b>
                    </span>
                  ))}
                </div>
              )}
            </section>
            <div className={s.rightStack}>
              <section className={"panel " + s.section}>
                <div className={s.row}>
                  <h2>Exercise</h2>
                  {minutes > 0 && <span>{formatDuration(minutes)}</span>}
                </div>
                {activity.map((ex) => (
                  <button
                    key={ex.id}
                    className={s.row}
                    disabled={ex.id < 0}
                    onClick={() => edit({ kind: "Exercise", row: ex })}
                  >
                    <Dumbbell />
                    <span>{ex.activity_type}</span>
                    <small>{formatDuration(ex.duration_minutes)}</small>
                    <ChevronRight />
                  </button>
                ))}
                <button
                  className={s.row}
                  onClick={() => edit({ kind: "Exercise" })}
                >
                  <Plus />
                  <span>Add exercise</span>
                </button>
                {!activity.length && (
                  <div className={s.quick}>
                    {commonActivities.map((name) => (
                      <button
                        key={name}
                        onClick={() =>
                          edit({ kind: "Exercise", suggestion: name })
                        }
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </section>
              <DayNotes
                key={date}
                initialNotes={day.activity ?? ""}
                onSave={(notes) =>
                  save.mutate({
                    date,
                    entry: { kind: "Notes", value: notes || null },
                  })
                }
              />
            </div>
          </div>
        </>
      ) : tab === "Trends" ? (
        <DashboardPanel profile={baseProfile} goals={goals} logs={logs} />
      ) : (
        <CalendarPanel
          calView={calView}
          calCursor={cursor}
          cells={calView === "month" ? monthGrid(cursor) : weekGrid(cursor)}
          logsByDate={new Map(logs.map((l) => [l.log_date, l]))}
          goals={goals}
          mealsByLog={grouped(meals, (m) => m.daily_log_id)}
          itemsByMeal={grouped(mealItems, (i) => i.meal_id)}
          exercisesByLog={grouped(exercises, (e) => e.daily_log_id)}
          onViewChange={setCalView}
          onShift={(dir) =>
            setCalCursor(
              calView === "month"
                ? new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1)
                : addDays(cursor, dir * 7),
            )
          }
          onSelectDay={choose}
        />
      )}
      {editor && (
        <DayLogForm
          {...current}
          food={food.map((m) => ({
            ...m,
            description: foodText(m, mealItems),
          }))}
          history={
            editor.kind === "Food"
              ? recentMeals(logs, meals, today).map((m) => ({
                  ...m,
                  description: foodText(m, mealItems),
                }))
              : []
          }
          editor={editor}
          close={() => edit(null)}
          save={(entry) => {
            save.mutate({ date, entry });
            edit(null);
          }}
        />
      )}
      {showSettings && (
        <SettingsPanel
          profile={baseProfile}
          goals={goals}
          onSave={saveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
      <div className="mt-auto flex justify-end pt-4">
        <GuideButton userId={userId} pageId="health" label="Show page overview" />
      </div>
    </main>
      )}
    </SkeletonCrossfade>
  );
}
