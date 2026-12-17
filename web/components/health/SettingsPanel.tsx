import { FormEvent, useMemo, useState } from "react";
import { Modal } from "@/components/homebase/Modal";
import s from "@/styles/health.module.css";
import { Trash2 } from "lucide-react";
import {
  GoalType,
  HealthProfile,
  WeightGoal,
  macroPercentTotal,
  macrosFromCaloriesAndPercents,
  percentsFromGrams,
} from "@/lib/health";

export type GoalDraft = {
  key: string;
  existingId?: number;
  target_weight: string;
  target_date: string;
  reward: string;
  remove?: boolean;
};

function emptyGoalDraft(): GoalDraft {
  return {
    key: `new-${crypto.randomUUID()}`,
    target_weight: "",
    target_date: "",
    reward: "",
  };
}

export type HealthTargets = {
  profile: Partial<HealthProfile>;
  goals: GoalDraft[];
  deadline?: { title: string; event_date: string; notes: string | null };
};

export default function SettingsPanel({
  profile,
  goals,
  onClose,
  onSave,
}: {
  profile: HealthProfile;
  goals: WeightGoal[];
  onClose: () => void;
  onSave: (payload: HealthTargets) => Promise<void>;
}) {
  const initialPct = percentsFromGrams(profile.calories_goal, {
    protein: profile.protein_goal ?? undefined,
    carbs: profile.carbs_goal ?? undefined,
    fat: profile.fat_goal ?? undefined,
  });

  const [deadline, setDeadline] = useState({
    title: "",
    event_date: "",
    notes: "",
  });
  const [goalType, setGoalType] = useState<GoalType>(profile.goal_type);
  const [currentWeight, setCurrentWeight] = useState(
    profile.current_weight != null ? String(profile.current_weight) : "",
  );
  const [calories, setCalories] = useState(
    profile.calories_goal != null ? String(profile.calories_goal) : "",
  );
  const [proteinPct, setProteinPct] = useState(String(initialPct.protein));
  const [carbsPct, setCarbsPct] = useState(String(initialPct.carbs));
  const [fatPct, setFatPct] = useState(String(initialPct.fat));
  const [goalDrafts, setGoalDrafts] = useState<GoalDraft[]>(() => {
    const sorted = [...goals].sort((a, b) =>
      a.target_date.localeCompare(b.target_date),
    );
    if (sorted.length === 0) return [];
    return sorted.map((g) => ({
      key: `id-${g.id}`,
      existingId: g.id,
      target_weight: String(g.target_weight),
      target_date: g.target_date,
      reward: g.reward ?? "",
    }));
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const cal = Number(calories) || 0;
  const percents = useMemo(
    () => ({
      protein: Number(proteinPct) || 0,
      carbs: Number(carbsPct) || 0,
      fat: Number(fatPct) || 0,
    }),
    [proteinPct, carbsPct, fatPct],
  );
  const grams = macrosFromCaloriesAndPercents(cal, percents);
  const total = macroPercentTotal(percents);

  const visibleGoals = goalDrafts.filter((g) => !g.remove);

  function updateGoal(key: string, patch: Partial<GoalDraft>) {
    setGoalDrafts((prev) =>
      prev.map((g) => (g.key === key ? { ...g, ...patch } : g)),
    );
  }

  function addGoal() {
    setGoalDrafts((prev) => [...prev, emptyGoalDraft()]);
  }

  function removeGoal(key: string) {
    setGoalDrafts((prev) => {
      const target = prev.find((g) => g.key === key);
      if (!target) return prev;
      if (target.existingId) {
        return prev.map((g) => (g.key === key ? { ...g, remove: true } : g));
      }
      const next = prev.filter((g) => g.key !== key);
      return next;
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (cal && total !== 100) {
      setErr("Macro percents must total 100%.");
      return;
    }

    const title = deadline.title.trim();
    if (
      (title || deadline.event_date || deadline.notes.trim()) &&
      (!title || !deadline.event_date)
    ) {
      setErr("Give the deadline a name and a date.");
      return;
    }
    const incomplete = visibleGoals.find(
      (g) =>
        (g.target_weight && !g.target_date) ||
        (!g.target_weight && g.target_date),
    );
    if (incomplete) {
      setErr("Each weight goal needs both a target weight and a date.");
      return;
    }

    setSaving(true);
    setErr(null);
    try {
      await onSave({
        profile: {
          goal_type: goalType,
          current_weight: Number(currentWeight) || null,
          calories_goal: cal || null,
          protein_goal: cal ? grams.protein : null,
          carbs_goal: cal ? grams.carbs : null,
          fat_goal: cal ? grams.fat : null,
        },
        goals: goalDrafts,
        deadline: title
          ? { ...deadline, title, notes: deadline.notes.trim() || null }
          : undefined,
      });
      onClose();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Health targets" close={onClose}>
      <form className={"hb-form " + s.form} onSubmit={submit}>
        <label>
          Goal
          <select
            value={goalType}
            onChange={(e) => setGoalType(e.target.value as GoalType)}
          >
            <option value="maintain">Maintain weight</option>
            <option value="lose_weight">Lose weight</option>
            <option value="gain_weight">Gain weight</option>
          </select>
        </label>
        <div className={s.fields}>
          <label>
            Current weight
            <input
              type="number"
              min=".01"
              step="any"
              placeholder="Optional"
              value={currentWeight}
              onChange={(e) => setCurrentWeight(e.target.value)}
            />
          </label>
          <label>
            Daily calories
            <input
              type="number"
              min="1"
              placeholder="Optional"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
          </label>
        </div>
        {cal > 0 && (
          <details>
            <summary>Macro split · {total}%</summary>
            <div className={s.fields}>
              {(
                [
                  ["Protein", proteinPct, setProteinPct],
                  ["Carbs", carbsPct, setCarbsPct],
                  ["Fat", fatPct, setFatPct],
                ] as const
              ).map(([label, value, set]) => (
                <label key={label}>
                  {label} %
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={value}
                    onChange={(e) => set(e.target.value)}
                  />
                </label>
              ))}
            </div>
          </details>
        )}
        {visibleGoals.map((g) => (
          <fieldset key={g.key}>
            <div className={s.fields}>
              <label>
                Target weight
                <input
                  type="number"
                  min=".01"
                  step="any"
                  value={g.target_weight}
                  onChange={(e) =>
                    updateGoal(g.key, { target_weight: e.target.value })
                  }
                />
              </label>
              <label>
                By date
                <input
                  type="date"
                  value={g.target_date}
                  onChange={(e) =>
                    updateGoal(g.key, { target_date: e.target.value })
                  }
                />
              </label>
              <button
                className="hb-icon"
                type="button"
                aria-label="Remove goal"
                onClick={() => removeGoal(g.key)}
                style={{ flex: "none" }}
              >
                <Trash2 />
              </button>
            </div>
            <label>
              Reward
              <input
                placeholder="Optional"
                value={g.reward}
                onChange={(e) => updateGoal(g.key, { reward: e.target.value })}
              />
            </label>
          </fieldset>
        ))}
        <button className="hb-secondary" type="button" onClick={addGoal}>
          + Add weight goal
        </button>
        {!profile.onboarded_at && (
          <details>
            <summary>Optional deadline</summary>
            <label>
              Name
              <input
                value={deadline.title}
                onChange={(e) =>
                  setDeadline({ ...deadline, title: e.target.value })
                }
              />
            </label>
            <label>
              Date
              <input
                type="date"
                value={deadline.event_date}
                onChange={(e) =>
                  setDeadline({ ...deadline, event_date: e.target.value })
                }
              />
            </label>
            <label>
              Notes
              <textarea
                value={deadline.notes}
                onChange={(e) =>
                  setDeadline({ ...deadline, notes: e.target.value })
                }
              />
            </label>
          </details>
        )}
        {err && <p role="alert">{err}</p>}
        <footer>
          <button className="hb-secondary" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="hb-primary" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
