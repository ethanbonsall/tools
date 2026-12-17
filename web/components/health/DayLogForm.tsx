import { FoodFields, useFoodData } from "./FoodFields";
import { useState, type FormEvent } from "react";
import { Modal } from "@/components/homebase/Modal";
import { parseMealItems, serializeMealItems } from "@/lib/foods";
import {
  formatDuration,
  logOverallEnergy,
  logOverallMood,
  type MealType,
  type Meal,
  type Exercise,
} from "@/lib/health";
import { type Entry, type dayView } from "@/lib/healthEntry";
import s from "@/styles/health.module.css";

export const commonActivities = [
  "Walk",
  "Run",
  "Bike",
  "Strength",
  "Pickleball",
  "Yoga",
];
export const meals = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snacks",
};
export const ratings = {
  Mood: ["Awful", "Low", "Okay", "Good", "Great"],
  Energy: ["Drained", "Low", "Steady", "High", "Energized"],
};
export type Editor =
  | { kind: "Energy" | "Mood" | "Sleep" | "Weight" }
  | { kind: "Exercise"; row?: Exercise; suggestion?: string }
  | { kind: "Food"; type: MealType; itemIndex?: number | null };
type Props = ReturnType<typeof dayView> & {
  history: Meal[];
  editor: Editor;
  close: () => void;
  save: (entry: Entry) => void;
};

function Choices({
  values,
  value,
  set,
}: {
  values: readonly string[];
  value: string;
  set: (val: string) => void;
}) {
  return (
    <div className={s.choices}>
      {values.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => set(v)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
export default function DayLogForm({
  editor,
  history,
  close,
  save,
  day,
  food,
  activity,
}: Props) {
  const kind = editor.kind;
  const row = editor.kind === "Exercise" ? editor.row : undefined;
  const meal =
    editor.kind === "Food"
      ? food.find((m) => m.meal_type === editor.type)
      : undefined;
  const { foods: catalogFoods } = useFoodData(
    editor.kind === "Food" ? meal : undefined,
    editor.kind === "Food" ? history : [],
  );
  const itemIndex = editor.kind === "Food" ? (editor.itemIndex ?? null) : null;
  const score = kind === "Energy" ? logOverallEnergy(day) : logOverallMood(day);
  const sleep =
    day.sleep_hours == null ? null : Math.round(day.sleep_hours * 60);
  const [hours, setHours] = useState(
    sleep === null ? "" : String(Math.floor(sleep / 60)),
  );
  const [minutes, setMinutes] = useState(
    sleep === null ? "" : String(sleep % 60),
  );
  const [name, setName] = useState(
    row?.activity_type ??
      (editor.kind === "Exercise" ? (editor.suggestion ?? "") : ""),
  );
  const [duration, setDuration] = useState(String(row?.duration_minutes ?? ""));
  const [weight, setWeight] = useState(String(day.weight ?? ""));
  const [rating, setRating] = useState(score == null ? 0 : Math.round(score));
  const [error, setError] = useState("");
  const hasValue =
    kind === "Exercise"
      ? !!row
      : kind === "Food"
        ? itemIndex != null && !!meal
        : kind === "Weight"
          ? day.weight != null
          : kind === "Sleep"
            ? sleep !== null
            : score != null;
  const title =
    editor.kind === "Food"
      ? itemIndex != null
        ? `Edit ${meals[editor.type]} item`
        : meal
          ? `Add to ${meals[editor.type]}`
          : meals[editor.type]
      : kind === "Exercise"
        ? row
          ? "Edit exercise"
          : "Add exercise"
        : kind;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const numeric = (key: string) => {
      const val = fields.get(key);
      return val != null && String(val).trim() !== "" ? Number(val) : null;
    };
    switch (editor.kind) {
      case "Energy":
      case "Mood":
        if (rating) save({ kind: editor.kind, value: rating });
        return;
      case "Sleep": {
        const total = Number(hours) * 60 + Number(minutes);
        if ((!hours && !minutes) || total > 1440)
          return setError("Enter a duration up to 24 hours.");
        save({ kind: "Sleep", value: total });
        return;
      }
      case "Weight":
        save({ kind: "Weight", value: Number(weight) });
        return;
      case "Exercise":
        if (!name.trim() && !duration)
          return setError("Enter an activity or a duration.");
        save({
          kind: "Exercise",
          exercise: {
            id: row?.id ?? -Date.now(),
            activity_type: name.trim() || "Exercise",
            duration_minutes: duration ? Number(duration) : null,
            sort_order:
              row?.sort_order ?? (activity.at(-1)?.sort_order ?? -1) + 1,
          },
        });
        return;
      case "Food": {
        const description = String(fields.get("foods") ?? "")
          .split("\n")
          .map((v) => v.trim())
          .filter(Boolean)
          .join("\n");
        const macros = {
          calories: numeric("Calories"),
          protein: numeric("Protein"),
          carbs: numeric("Carbs"),
          fat: numeric("Fat"),
        };
        if (!description && Object.values(macros).every((n) => n === null))
          return setError("Enter a food or a nutrition value.");
        save({
          kind: "Food",
          meal: {
            id: meal?.id ?? -1,
            meal_type: editor.type,
            description: description || null,
            ...macros,
          },
        });
        return;
      }
    }
  }
  function clear() {
    if (editor.kind === "Exercise") {
      if (row) save({ kind: "Exercise", exercise: row, remove: true });
    } else if (editor.kind === "Food") {
      if (!meal) return;
      if (itemIndex != null) {
        const items = parseMealItems(meal, catalogFoods);
        const remaining = items.filter((_, idx) => idx !== itemIndex);
        if (remaining.length === 0) {
          save({ kind: "Food", meal, remove: true });
        } else {
          const next = serializeMealItems(remaining);
          save({
            kind: "Food",
            meal: {
              id: meal.id,
              meal_type: editor.type,
              description: next.description,
              calories: next.calories,
              protein: next.protein,
              carbs: next.carbs,
              fat: next.fat,
            },
          });
        }
      } else {
        save({ kind: "Food", meal, remove: true });
      }
    } else save({ kind: editor.kind, value: null });
  }
  return (
    <Modal title={title} close={close}>
      <form className={"hb-form " + s.form} onSubmit={submit}>
        {(kind === "Energy" || kind === "Mood") && (
          <>
            <p>
              {kind === "Energy"
                ? "How much energy did you have?"
                : "How did you feel?"}
            </p>
            <div className={s.ratings}>
              {ratings[kind].map((label, i) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setRating(i + 1)}
                  aria-pressed={rating === i + 1}
                >
                  <b>{i + 1}</b>
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        {kind === "Sleep" && (
          <>
            <p>How long did you sleep?</p>
            <div className={s.fields}>
              <label>
                Hours
                <input
                  data-focus
                  type="number"
                  min="0"
                  max="24"
                  inputMode="numeric"
                  placeholder="0"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                />
              </label>
              <label>
                Minutes
                <input
                  type="number"
                  min="0"
                  max="59"
                  inputMode="numeric"
                  placeholder="0"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
            </div>
            <Choices
              values={["6h", "7h", "8h", "9h"]}
              value={formatDuration(Number(hours) * 60 + Number(minutes))}
              set={(v) => {
                setHours(v.slice(0, -1));
                setMinutes("0");
              }}
            />
          </>
        )}
        {kind === "Weight" && (
          <label>
            Weight
            <input
              type="number"
              data-focus
              required
              step="any"
              min="0.01"
              inputMode="decimal"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
          </label>
        )}
        {kind === "Exercise" && (
          <>
            <label>
              Activity
              <input
                data-focus
                placeholder="Choose below or type your own"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <Choices values={commonActivities} value={name} set={setName} />
            <label>
              Minutes
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="1440"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </label>
            <Choices
              values={["15", "30", "45", "60"]}
              value={duration}
              set={setDuration}
            />
          </>
        )}
        {kind === "Food" && editor.kind === "Food" && (
          <FoodFields
            meal={meal}
            history={history}
            mealLabel={meals[editor.type]}
            itemIndex={itemIndex}
          />
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          {hasValue ? (
            <button type="button" className={s.clear} onClick={clear}>
              {kind === "Food" && itemIndex != null ? "Remove item" : "Remove entry"}
            </button>
          ) : (
            <button type="button" className="hb-secondary" onClick={close}>
              Cancel
            </button>
          )}
          <button
            type="submit"
            className="hb-primary"
            disabled={(kind === "Energy" || kind === "Mood") && !rating}
          >
            Save
          </button>
        </footer>
      </form>
    </Modal>
  );
}
