import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, X } from "lucide-react";
import { FoodPicker, lookupBrands } from "./FoodPicker";
import { Skeleton } from "@/components/tools/Skeleton";
import type { Meal } from "@/lib/health";
import {
  brandId,
  itemDisplayName,
  itemMacros,
  itemSubtitle,
  nutrientKeys,
  parseMealItems,
  portionLabel,
  portionsFor,
  recentFoods,
  rounded,
  serializeMealItems,
  totals,
  type Food,
  type MacrosTuple,
  type MealItemEntry,
  type Recent,
  type Serving,
} from "@/lib/foods";
import s from "@/styles/health.module.css";

const empty: Food[] = [];
const labels = ["Calories", "Protein", "Carbs", "Fat"];

export function useFoodData(meal?: Meal, history: Meal[] = []) {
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

  return {
    catalog,
    saved,
    foods,
    loading,
    failed: catalog.isError || saved.isError,
  };
}

function emptyMacros(): [string, string, string, string] {
  return ["", "", "", ""];
}

function toMacroStrings(m: MacrosTuple): [string, string, string, string] {
  return [
    m[0] == null ? "" : String(m[0]),
    m[1] == null ? "" : String(m[1]),
    m[2] == null ? "" : String(m[2]),
    m[3] == null ? "" : String(m[3]),
  ];
}

function parseMacroInputs(vals: readonly string[]): MacrosTuple {
  return vals.map((v) =>
    v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v),
  ) as MacrosTuple;
}

export function FoodFields({
  meal,
  history,
  mealLabel,
  itemIndex = null,
}: {
  meal?: Meal;
  history: Meal[];
  mealLabel: string;
  itemIndex?: number | null;
}) {
  const { catalog, foods, loading, failed } = useFoodData(meal, history);

  const savedFoods = useMemo(
    () => (loading ? [] : recentFoods(history, foods, Infinity)),
    [history, foods, loading],
  );
  const recent = useMemo(() => savedFoods.slice(0, 10), [savedFoods]);

  const existingItems = useMemo(
    () => parseMealItems(meal, foods),
    [foods, meal],
  );

  const isEditingSingle =
    itemIndex != null && itemIndex >= 0 && itemIndex < existingItems.length;
  const targetItem = isEditingSingle ? existingItems[itemIndex] : undefined;

  // Determine legacy adjustment from untagged multi-item meals
  const legacyOffset = useMemo(() => {
    if (!meal) return [0, 0, 0, 0];
    const tagged = serializeMealItems(existingItems);
    return nutrientKeys.map((k, i) => {
      const mealVal = meal[k];
      const taggedVal = tagged[k];
      if (mealVal == null) return 0;
      return rounded(Number(mealVal) - Number(taggedVal ?? 0), i);
    });
  }, [existingItems, meal]);

  // Initial mode based on whether we're editing a manual item vs searching/adding
  const defaultMode: "search" | "manual" =
    targetItem?.kind === "manual" ? "manual" : "search";
  const [modeOverride, setModeOverride] = useState<"search" | "manual">();
  const mode = modeOverride ?? defaultMode;

  // Add mode queue
  const [queued, setQueued] = useState<MealItemEntry[]>([]);

  // Manual inputs (used for adding a manual item OR editing a manual item)
  const [manualName, setManualName] = useState<string>();
  const [manualMacros, setManualMacros] = useState<string[]>();

  // Single-item edit state
  const [editedSingle, setEditedSingle] = useState<MealItemEntry>();

  const activeSingle = editedSingle ?? targetItem;

  const displayedManualName =
    manualName ?? (targetItem?.kind === "manual" ? targetItem.name : "");
  const displayedManualMacros =
    manualMacros ??
    (targetItem?.kind === "manual"
      ? toMacroStrings(targetItem.macros)
      : emptyMacros());

  function addServing(serving: Serving) {
    const entry: MealItemEntry = {
      id: `q-${serving.food.id}-${Date.now()}-${Math.random()}`,
      kind: "serving",
      serving,
    };
    if (isEditingSingle) {
      setEditedSingle(entry);
      setModeOverride("search");
      return;
    }
    setQueued((prev) => [...prev, entry]);
  }

  function reuseRecent(r: Recent) {
    if ("serving" in r) return addServing(r.serving);
    const macros: MacrosTuple = [
      r.manual?.calories ?? null,
      r.manual?.protein ?? null,
      r.manual?.carbs ?? null,
      r.manual?.fat ?? null,
    ];
    const entry: MealItemEntry = {
      id: `qm-${Date.now()}-${Math.random()}`,
      kind: "manual",
      name: r.name,
      macros,
    };
    if (isEditingSingle) {
      setEditedSingle(entry);
      setManualName(r.name);
      setManualMacros(toMacroStrings(macros));
      setModeOverride("manual");
      return;
    }
    setQueued((prev) => [...prev, entry]);
  }

  function queueManualItem() {
    const trimmed = displayedManualName.trim();
    const parsedMacros = parseMacroInputs(displayedManualMacros);
    const hasMacros = parsedMacros.some((v) => v != null);
    if (!trimmed && !hasMacros) return;
    const entry: MealItemEntry = {
      id: `qm-${Date.now()}-${Math.random()}`,
      kind: "manual",
      name: trimmed || "Custom item",
      macros: parsedMacros,
    };
    setQueued((prev) => [...prev, entry]);
    setManualName("");
    setManualMacros(emptyMacros());
  }

  function updateQueued(i: number, patch: Partial<Serving>) {
    setQueued((prev) =>
      prev.map((row, j) =>
        j === i && row.kind === "serving"
          ? { ...row, serving: { ...row.serving, ...patch } }
          : row,
      ),
    );
  }

  // Build final meal payload for hidden form fields
  const finalEntries = useMemo(() => {
    if (isEditingSingle && activeSingle) {
      const replacement: MealItemEntry =
        mode === "manual"
          ? {
              ...activeSingle,
              kind: "manual",
              name: displayedManualName.trim() || "Custom item",
              macros: parseMacroInputs(displayedManualMacros),
            }
          : activeSingle;
      return existingItems.map((it, idx) =>
        idx === itemIndex ? replacement : it,
      );
    }

    const pendingName = displayedManualName.trim();
    const pendingMacros = parseMacroInputs(displayedManualMacros);
    const hasPendingManual =
      !isEditingSingle &&
      mode === "manual" &&
      (Boolean(pendingName) || pendingMacros.some((v) => v != null));

    const extras = hasPendingManual
      ? [
          ...queued,
          {
            id: "pending-manual",
            kind: "manual" as const,
            name: pendingName || "Custom item",
            macros: pendingMacros,
          },
        ]
      : queued;

    return [...existingItems, ...extras];
  }, [
    activeSingle,
    displayedManualMacros,
    displayedManualName,
    existingItems,
    isEditingSingle,
    itemIndex,
    mode,
    queued,
  ]);

  const serialized = useMemo(() => {
    const base = serializeMealItems(finalEntries);
    const addOff = (val: number | null, off: number, idx: number) => {
      if (val == null && off === 0) return null;
      return Math.max(0, rounded((val ?? 0) + off, idx));
    };
    return {
      description: base.description ?? "",
      calories: addOff(base.calories, legacyOffset[0], 0),
      protein: addOff(base.protein, legacyOffset[1], 1),
      carbs: addOff(base.carbs, legacyOffset[2], 2),
      fat: addOff(base.fat, legacyOffset[3], 3),
    };
  }, [finalEntries, legacyOffset]);

  if (loading && meal?.description?.includes(" × "))
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading meal">
        <Skeleton className="h-10 w-full" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
    );

  // Single-item serving macro helpers
  const singleServingMacros =
    activeSingle?.kind === "serving"
      ? toMacroStrings(itemMacros(activeSingle))
      : emptyMacros();

  return (
    <>
      <div
        className={s.modeSwitch}
        role="group"
        aria-label="Food entry method"
      >
        <button
          type="button"
          aria-pressed={mode === "search"}
          onClick={() => setModeOverride("search")}
        >
          {mode === "search" && (
            <motion.span
              layoutId="health-food-mode"
              className={s.modeThumb}
              transition={{ type: "spring", stiffness: 520, damping: 36 }}
            />
          )}
          Search foods
        </button>
        <button
          type="button"
          aria-pressed={mode === "manual"}
          onClick={() => {
            if (isEditingSingle && activeSingle?.kind === "serving") {
              setManualName(activeSingle.serving.food.name);
              setManualMacros(singleServingMacros);
            }
            setModeOverride("manual");
          }}
        >
          {mode === "manual" && (
            <motion.span
              layoutId="health-food-mode"
              className={s.modeThumb}
              transition={{ type: "spring", stiffness: 520, damping: 36 }}
            />
          )}
          Manual entry
        </button>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {mode === "search" ? (
          <motion.div
            key="search"
            className="grid gap-3"
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -8 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
          >
            <FoodPicker
              foods={catalog.data ?? empty}
              recent={recent}
              saved={savedFoods}
              loading={loading}
              failed={failed}
              add={addServing}
              reuse={reuseRecent}
            />
            {isEditingSingle && activeSingle?.kind === "serving" && (
              <div className={s.serving}>
                <div>
                  <strong>{activeSingle.serving.food.name}</strong>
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
                      value={activeSingle.serving.quantity}
                      onChange={(e) =>
                        setEditedSingle({
                          ...activeSingle,
                          overrideMacros: undefined,
                          serving: {
                            ...activeSingle.serving,
                            quantity: e.target.value,
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    Serving size
                    <select
                      value={portionsFor(activeSingle.serving.food).findIndex(
                        (p) =>
                          p[0] === activeSingle.serving.portion[0] &&
                          p[1] === activeSingle.serving.portion[1],
                      )}
                      onChange={(e) => {
                        const opts = portionsFor(activeSingle.serving.food);
                        setEditedSingle({
                          ...activeSingle,
                          overrideMacros: undefined,
                          serving: {
                            ...activeSingle.serving,
                            portion: opts[Number(e.target.value)],
                          },
                        });
                      }}
                    >
                      {portionsFor(activeSingle.serving.food).map((p, j) => (
                        <option key={j} value={j}>
                          {portionLabel(p, activeSingle.serving.food.unit)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className={s.nutrition}>
                  {labels.map((key, i) => (
                    <label key={key}>
                      {key}
                      {i ? " (g)" : ""}
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={singleServingMacros[i]}
                        onChange={(e) => {
                          const cur = itemMacros(activeSingle);
                          const next = [...cur] as MacrosTuple;
                          next[i] =
                            e.target.value === ""
                              ? null
                              : Number(e.target.value);
                          setEditedSingle({
                            ...activeSingle,
                            overrideMacros: next,
                          });
                        }}
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="manual"
            className={s.manualBox}
            initial={{ opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 8 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
          >
            <div className={s.manualTopRow}>
              <label>
                Food name
                <input
                  data-focus={!isEditingSingle || mode === "manual"}
                  maxLength={140}
                  placeholder="e.g. Homemade burrito, Latte"
                  value={displayedManualName}
                  onChange={(e) => setManualName(e.target.value)}
                />
              </label>
              {!isEditingSingle && (
                <button
                  type="button"
                  className="hb-secondary"
                  disabled={
                    !displayedManualName.trim() &&
                    displayedManualMacros.every((v) => !v.trim())
                  }
                  onClick={queueManualItem}
                >
                  <Plus size={15} />
                  Add to {mealLabel}
                </button>
              )}
            </div>
            <div className={s.nutrition}>
              {labels.map((key, i) => (
                <label key={key}>
                  {key}
                  {i ? " (g)" : ""}
                  <input
                    type="number"
                    placeholder="—"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={displayedManualMacros[i]}
                    onChange={(e) => {
                      const next = displayedManualMacros.slice();
                      next[i] = e.target.value;
                      setManualMacros(next);
                    }}
                  />
                </label>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!isEditingSingle && (
        <div className={s.queuedSection}>
          <div className={s.queuedHead}>
            <span>
              {queued.length > 0
                ? `Adding ${queued.length} item${queued.length === 1 ? "" : "s"} to ${mealLabel}`
                : `Items for ${mealLabel}`}
            </span>
            {queued.length > 0 && (
              <span>
                {rounded(
                  queued.reduce(
                    (acc, q) => acc + Number(itemMacros(q)[0] ?? 0),
                    0,
                  ),
                  0,
                )}{" "}
                kcal
              </span>
            )}
          </div>
          {queued.length === 0 ? (
            <div className={s.queuedPlaceholder}>
              Search above or switch to Manual entry to add items.
            </div>
          ) : (
            queued.map((item, i) => {
              const kcal = itemMacros(item)[0];
              if (item.kind === "manual") {
                return (
                  <div className={s.serving} key={item.id}>
                    <div>
                      <strong>{itemDisplayName(item)}</strong>
                      <div className="flex items-center gap-2">
                        {kcal != null && (
                          <small className="text-muted">{kcal} kcal</small>
                        )}
                        <button
                          className="hb-icon"
                          type="button"
                          aria-label={"Remove " + itemDisplayName(item)}
                          onClick={() =>
                            setQueued((prev) => prev.filter((_, j) => j !== i))
                          }
                        >
                          <X />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }
              const options = portionsFor(item.serving.food);
              return (
                <div className={s.serving} key={item.id}>
                  <div>
                    <strong>{item.serving.food.name}</strong>
                    <div className="flex items-center gap-2">
                      <small className="text-muted">
                        {Math.round(totals([item.serving])[0])} kcal
                      </small>
                      <button
                        className="hb-icon"
                        type="button"
                        aria-label={"Remove " + item.serving.food.name}
                        onClick={() =>
                          setQueued((prev) => prev.filter((_, j) => j !== i))
                        }
                      >
                        <X />
                      </button>
                    </div>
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
                        value={item.serving.quantity}
                        onChange={(e) =>
                          updateQueued(i, { quantity: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Serving size
                      <select
                        value={options.findIndex(
                          (p) =>
                            p[0] === item.serving.portion[0] &&
                            p[1] === item.serving.portion[1],
                        )}
                        onChange={(e) =>
                          updateQueued(i, {
                            portion: options[Number(e.target.value)],
                          })
                        }
                      >
                        {options.map((p, j) => (
                          <option key={j} value={j}>
                            {portionLabel(p, item.serving.food.unit)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Hidden inputs carrying complete merged meal totals & items */}
      <input type="hidden" name="foods" value={serialized.description} />
      <input
        type="hidden"
        name="Calories"
        value={serialized.calories ?? ""}
      />
      <input type="hidden" name="Protein" value={serialized.protein ?? ""} />
      <input type="hidden" name="Carbs" value={serialized.carbs ?? ""} />
      <input type="hidden" name="Fat" value={serialized.fat ?? ""} />
      {isEditingSingle && (
        <input
          type="hidden"
          name="removeSingleItemSummary"
          value={serialized.description}
        />
      )}

      {(!isEditingSingle || activeSingle?.kind === "serving") && (
        <small className={s.source}>
          {isEditingSingle ? (
            `${itemDisplayName(activeSingle!)} · ${itemSubtitle(activeSingle!)}`
          ) : (
            <>
              Estimates from{" "}
              <a
                href="https://fdc.nal.usda.gov/download-datasets/"
                target="_blank"
                rel="noreferrer"
              >
                USDA FoodData Central
              </a>
            </>
          )}
        </small>
      )}
    </>
  );
}
