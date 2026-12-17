import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FoodPicker, lookupBrands } from "./FoodPicker";
import { X } from "lucide-react";
import { Skeleton } from "@/components/tools/Skeleton";
import type { Meal } from "@/lib/health";
import {
  describe,
  brandId,
  recentFoods,
  nutrientKeys,
  portionLabel,
  portionsFor,
  readMeal,
  rounded,
  type Recent,
  totals,
  type Food,
  type Serving,
} from "@/lib/foods";
import s from "@/styles/health.module.css";

const empty: Food[] = [];
const labels = ["Calories", "Protein", "Carbs", "Fat"];
export function FoodFields({
  meal,
  history,
}: {
  meal?: Meal;
  history: Meal[];
}) {
  const catalog = useQuery({
    queryKey: ["food-catalog", "fndds-2024"],
    queryFn: async ({ signal }) => {
      const r = await fetch("/foods-fndds-2024.json", { signal });
      if (!r.ok) throw Error("Food catalog unavailable");
      return (await r.json()) as Food[];
    },
    staleTime: Infinity,
  });
  const ids = useMemo(() => {
    const lines = [
      meal?.description,
      ...history.slice(0, 30).map((m) => m.description),
    ].flatMap((t) => t?.split("\n") ?? []);
    return [...new Set(lines.map(brandId).filter((id): id is number => !!id))]
      .slice(0, 100)
      .sort((a, b) => a - b);
  }, [history, meal?.description]);
  const saved = useQuery({
    queryKey: ["health-food-products", ids],
    enabled: ids.length > 0,
    queryFn: ({ signal }) => lookupBrands({ ids }, signal),
    staleTime: Infinity,
    retry: 1,
  });
  const loading = catalog.isPending || (ids.length > 0 && saved.isPending);
  const foods = useMemo(
    () => [...(catalog.data ?? empty), ...(saved.data ?? empty)],
    [catalog.data, saved.data],
  );
  const recent = useMemo(
    () => (loading ? [] : recentFoods(history, foods)),
    [history, foods, loading],
  );
  const initial = useMemo(
    () => readMeal(meal?.description ?? "", foods),
    [foods, meal?.description],
  );
  const [edited, setEdited] = useState<Serving[]>();
  const [custom, setCustom] = useState<string>();
  const rows = edited ?? initial.rows;
  const manual = custom ?? initial.manual;
  const [override, setOverride] = useState<(string | undefined)[]>([]);
  const [offset, setOffset] = useState<number[]>();
  const sum = totals(rows);
  const original = totals(initial.rows);
  // Preserve the manual part of a mixed meal, including corrections to USDA estimates.
  const adjustment =
    offset ??
    nutrientKeys.map((key, i) => (meal?.[key] ?? 0) - rounded(original[i], i));
  const displayed = nutrientKeys.map(
    (key, i) =>
      override[i] ??
      (!rows.length &&
      !adjustment[i] &&
      (initial.rows.length || meal?.[key] == null)
        ? ""
        : String(Math.max(0, rounded(sum[i] + adjustment[i], i)))),
  );
  function change(next: Serving[]) {
    setOffset(
      adjustment.map((n, i) =>
        override[i] == null ? n : Number(override[i]) - sum[i],
      ),
    );
    setOverride([]);
    setEdited(next);
  }
  function update(i: number, patch: Partial<Serving>) {
    change(rows.map((row, j) => (i === j ? { ...row, ...patch } : row)));
  }
  function add(serving: Serving) {
    change([...rows, serving]);
  }
  function reuse(r: Recent) {
    if ("serving" in r) return add(r.serving);
    setCustom([manual, r.name].filter(Boolean).join("\n"));
    setOverride(
      nutrientKeys.map((key, i) => {
        const value = r.manual?.[key];
        return value == null
          ? override[i]
          : String(rounded(Number(displayed[i]) + Number(value), i));
      }),
    );
  }
  if (loading && meal?.description?.includes(" × "))
    return <Skeleton className="h-56" />;
  return (
    <>
      <FoodPicker
        foods={catalog.data ?? empty}
        recent={recent}
        loading={loading}
        failed={saved.isError || catalog.isError}
        add={add}
        reuse={reuse}
      />
      {rows.map(({ food, portion, quantity }, i) => {
        const options = portionsFor(food);
        return (
          <div className={s.serving} key={food.id + "-" + i}>
            <div>
              <strong>{food.name}</strong>
              <button
                className="hb-icon"
                type="button"
                aria-label={"Remove " + food.name}
                onClick={() => change(rows.filter((_, j) => j !== i))}
              >
                <X />
              </button>
            </div>
            <div>
              <label>
                Quantity
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  required
                  inputMode="decimal"
                  value={quantity}
                  onChange={(e) => update(i, { quantity: e.target.value })}
                />
              </label>
              <label>
                Serving size
                <select
                  value={options.findIndex(
                    (p) => p[0] === portion[0] && p[1] === portion[1],
                  )}
                  onChange={(e) =>
                    update(i, { portion: options[Number(e.target.value)] })
                  }
                >
                  {options.map((p, j) => (
                    <option key={j} value={j}>
                      {portionLabel(p, food.unit)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        );
      })}
      <label>
        {rows.length ? "Other foods" : "Manual entry"}
        <textarea
          rows={2}
          placeholder="One food per line"
          value={manual}
          onChange={(e) => {
            setEdited(rows);
            setCustom(e.target.value);
          }}
        />
      </label>
      <input
        type="hidden"
        name="foods"
        value={[...rows.map(describe), manual].join("\n")}
      />
      <div className={s.nutrition}>
        {labels.map((key, i) => (
          <label key={key}>
            {key}
            {i ? " (g)" : ""}
            <input
              name={key}
              type="number"
              placeholder="—"
              min="0"
              step="any"
              inputMode="decimal"
              value={displayed[i]}
              onChange={(e) => {
                const values = override.slice();
                values[i] = e.target.value;
                setOverride(values);
              }}
            />
          </label>
        ))}
      </div>
      <small className={s.source}>
        Estimates from{" "}
        <a
          href="https://fdc.nal.usda.gov/download-datasets/"
          target="_blank"
          rel="noreferrer"
        >
          USDA FoodData Central
        </a>{" "}
        · Editable meal totals
      </small>
    </>
  );
}
