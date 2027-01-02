import { displayFood } from "@/lib/foods";
import {
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Target,
  UtensilsCrossed,
} from "lucide-react";
import {
  CalView,
  CalendarCell,
  DailyLog,
  Exercise,
  Meal,
  MealItem,
  WeightGoal,
  WEEKDAYS,
  formatDuration,
  formatMonthLabel,
  formatWeekLabel,
  logOverallEnergy,
  logOverallMood,
  startOfWeek,
  todayISO,
} from "@/lib/health";

const WEEKDAYS_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function ScoreDots({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-10 shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted">
        {label}
      </span>
      <div className="flex gap-0.5" aria-label={`${label} ${value ?? "none"}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            className={`h-1.5 w-1.5 rounded-full ${
              value != null && n <= Math.round(value) ? "bg-mint" : "bg-line"
            }`}
          />
        ))}
      </div>
      <span className="tabular-nums text-[11px] text-muted">
        {value != null ? value : "—"}
      </span>
    </div>
  );
}

function mealFoodLines(
  meals: Meal[],
  itemsByMeal: Map<number, MealItem[]>,
): string[] {
  const order = ["breakfast", "lunch", "dinner", "snack"] as const;
  const lines: string[] = [];
  for (const type of order) {
    const meal = meals.find((m) => m.meal_type === type);
    if (!meal) continue;
    const items = (itemsByMeal.get(meal.id) ?? [])
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((i) => i.description.trim())
      .filter(Boolean);
    if (items.length) {
      lines.push(...items);
    } else if (meal.description?.trim()) {
      lines.push(meal.description.trim());
    }
  }
  return lines.map(displayFood);
}

function dayCalories(meals: Meal[]): number | null {
  const total = meals.reduce((sum, m) => sum + (Number(m.calories) || 0), 0);
  return total > 0 ? total : null;
}

export default function CalendarPanel({
  calView,
  calCursor,
  cells,
  logsByDate,
  goals,
  mealsByLog,
  itemsByMeal,
  exercisesByLog,
  onViewChange,
  onShift,
  onSelectDay,
}: {
  calView: CalView;
  calCursor: Date;
  cells: CalendarCell[];
  logsByDate: Map<string, DailyLog>;
  goals: WeightGoal[];
  mealsByLog: Map<number, Meal[]>;
  itemsByMeal: Map<number, MealItem[]>;
  exercisesByLog: Map<number, Exercise[]>;
  onViewChange: (v: CalView) => void;
  onShift: (dir: -1 | 1) => void;
  onSelectDay: (iso: string) => void;
}) {
  const label =
    calView === "month"
      ? formatMonthLabel(calCursor)
      : formatWeekLabel(startOfWeek(calCursor));

  const goalsByDate = new Map<string, WeightGoal[]>();
  for (const g of goals) {
    const list = goalsByDate.get(g.target_date) ?? [];
    list.push(g);
    goalsByDate.set(g.target_date, list);
  }

  const isWeek = calView === "week";
  const dayHeaders = isWeek ? WEEKDAYS_FULL : WEEKDAYS;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Calendar</h2>
          <p className="text-sm text-muted">
            {isWeek
              ? "Week view shows meals, movement, and goals."
              : "Select a day to open its log."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-[var(--radius-control)] border border-line p-0.5 text-sm">
            {(["week", "month"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onViewChange(v)}
                className={`rounded-[var(--radius-sm)] px-3 py-1.5 capitalize transition-colors ${
                  calView === v
                    ? "bg-mint text-[var(--accent-fg)]"
                    : "text-muted hover:text-ink"
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onShift(-1)}
              className="rounded-[var(--radius-control)] border border-line p-2 text-muted transition-colors hover:bg-ink/5 hover:text-ink"
              aria-label="Previous"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[10rem] text-center text-sm font-medium">
              {label}
            </span>
            <button
              type="button"
              onClick={() => onShift(1)}
              className="rounded-[var(--radius-control)] border border-line p-2 text-muted transition-colors hover:bg-ink/5 hover:text-ink"
              aria-label="Next"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="panel overflow-x-auto">
        <div className={isWeek ? "min-w-[960px]" : ""}>
          <div className="grid shrink-0 grid-cols-7 border-b border-line">
            {dayHeaders.map((d, i) => (
              <div
                key={d}
                className="px-2 py-2 text-center text-xs font-medium uppercase tracking-wider text-muted"
              >
                {isWeek ? (
                  <>
                    <span className="sm:hidden">{WEEKDAYS[i]}</span>
                    <span className="hidden normal-case tracking-normal sm:inline">
                      {d}
                    </span>
                  </>
                ) : (
                  d
                )}
              </div>
            ))}
          </div>
          <div
            className={`grid min-h-0 flex-1 grid-cols-7 ${
              isWeek ? "grid-rows-1" : "grid-rows-6"
            }`}
          >
            {cells.map((cell) => {
              const log = logsByDate.get(cell.iso);
              const dayGoals = goalsByDate.get(cell.iso) ?? [];
              const selectedToday = cell.iso === todayISO();
              const energy = log ? logOverallEnergy(log) : null;
              const mood = log ? logOverallMood(log) : null;
              const weight = log?.weight;
              const dayMeals = log ? (mealsByLog.get(log.id) ?? []) : [];
              const dayExercises = log
                ? (exercisesByLog.get(log.id) ?? [])
                : [];
              const foodLines = mealFoodLines(dayMeals, itemsByMeal);
              const cals = dayCalories(dayMeals);
              const moveLines = dayExercises
                .filter((e) => e.activity_type.trim())
                .map(
                  (e) =>
                    `${e.activity_type}${
                      e.duration_minutes != null
                        ? ` · ${formatDuration(e.duration_minutes)}`
                        : ""
                    }`,
                );

              if (isWeek) {
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => onSelectDay(cell.iso)}
                    className="flex min-h-0 flex-col gap-1.5 overflow-hidden border-b border-r border-line p-2 text-left transition hover:bg-mint-soft/50 sm:p-2.5"
                  >
                    <div className="flex shrink-0 items-start justify-between gap-1">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-medium tabular-nums ${
                          selectedToday ? "bg-mint text-paper" : "text-muted"
                        }`}
                      >
                        {cell.day}
                      </span>
                      {weight != null ? (
                        <span className="rounded-md bg-paper px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-ink">
                          {weight}
                        </span>
                      ) : null}
                    </div>

                    {dayGoals.map((g) => (
                      <div
                        key={g.id}
                        className={`flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-medium leading-tight ${
                          g.hit ? "bg-mint/20 text-mint" : "bg-ink/5 text-ink"
                        }`}
                      >
                        <Target className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          Goal {g.target_weight}
                          {g.hit ? " · hit" : ""}
                        </span>
                      </div>
                    ))}

                    {log ? (
                      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
                        <div className="space-y-0.5">
                          <ScoreDots label="Mood" value={mood} />
                          <ScoreDots label="Energy" value={energy} />
                        </div>

                        {foodLines.length > 0 || cals != null ? (
                          <div className="min-h-0 overflow-hidden">
                            <div className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                              <UtensilsCrossed className="h-3 w-3" />
                              Food
                              {cals != null ? (
                                <span className="ml-auto font-normal normal-case tracking-normal tabular-nums">
                                  {Math.round(cals)} cal
                                </span>
                              ) : null}
                            </div>
                            <ul className="space-y-0.5 overflow-hidden text-[11px] leading-snug text-ink/80">
                              {foodLines.slice(0, 4).map((line, i) => (
                                <li key={i} className="truncate">
                                  {line}
                                </li>
                              ))}
                              {foodLines.length > 4 ? (
                                <li className="text-muted">
                                  +{foodLines.length - 4} more
                                </li>
                              ) : null}
                            </ul>
                          </div>
                        ) : null}

                        {moveLines.length > 0 ? (
                          <div className="min-h-0 overflow-hidden">
                            <div className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                              <Dumbbell className="h-3 w-3" />
                              Move
                            </div>
                            <ul className="space-y-0.5 overflow-hidden text-[11px] leading-snug text-ink/80">
                              {moveLines.slice(0, 3).map((line, i) => (
                                <li key={i} className="truncate">
                                  {line}
                                </li>
                              ))}
                              {moveLines.length > 3 ? (
                                <li className="text-muted">
                                  +{moveLines.length - 3} more
                                </li>
                              ) : null}
                            </ul>
                          </div>
                        ) : null}

                        {log.sleep_hours != null ? (
                          <div className="mt-auto text-[11px] text-muted">
                            Sleep {log.sleep_hours}h
                          </div>
                        ) : null}
                      </div>
                    ) : dayGoals.length === 0 ? (
                      <div className="mt-auto text-[11px] text-muted/50">
                        No log yet
                      </div>
                    ) : null}
                  </button>
                );
              }

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => onSelectDay(cell.iso)}
                  className={`flex min-w-0 flex-col items-center sm:items-start border-b border-r border-line p-1 sm:p-2 text-left transition hover:bg-mint-soft/50 ${
                    !cell.inMonth ? "opacity-35" : ""
                  }`}
                >
                  <span
                    className={`mb-1 flex h-7 w-7 items-center justify-center rounded-full text-sm font-medium tabular-nums ${
                      selectedToday ? "bg-mint text-paper" : "text-muted"
                    }`}
                  >
                    {cell.day}
                  </span>
                  {dayGoals.length > 0 ? (
                    <div className="mb-0.5 flex items-center gap-0.5 text-[10px] font-medium text-mint">
                      <Target className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate tabular-nums">
                        {dayGoals.map((g) => g.target_weight).join(" · ")}
                      </span>
                    </div>
                  ) : null}
                  {log && (
                    <span
                      className="sm:hidden mb-1 h-1.5 w-1.5 rounded-full bg-mint"
                      aria-label="Logged"
                    />
                  )}
                  {log ? (
                    <div className="mt-auto hidden sm:block space-y-0.5 text-[11px] leading-snug text-muted">
                      <div>
                        M {mood ?? "—"} · E {energy ?? "—"}
                      </div>
                      {weight != null ? (
                        <div className="tabular-nums">{weight}</div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="mt-auto hidden sm:block text-[11px] text-muted/50">
                      —
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
