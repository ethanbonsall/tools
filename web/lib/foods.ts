import type { Meal, DailyLog } from "./health";
export type Portion = [label: string, grams: number];
export type Food = {
  id: number;
  name: string;
  branded?: boolean;
  unit?: "g" | "ml";
  // USDA values per 100 g in the order given by nutrientKeys.
  per100: [number, number, number, number];
  portions: Portion[];
};
export const nutrientKeys = ["calories", "protein", "carbs", "fat"] as const;
export type Serving = { food: Food; portion: Portion; quantity: string };

export function portionsFor(food: Food): Portion[] {
  if (food.unit === "ml")
    return [
      ...food.portions,
      ["100 ml", 100],
      ["Milliliter", 1],
      ["Fluid ounce", 29.5735295625],
    ];
  return [
    ...food.portions,
    ["100 g", 100],
    ["Gram", 1],
    ["Ounce", 28.349523125],
  ];
}

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
// Prefer common preparations over sauces, desserts and other mixed dishes.
// IDs refer to the pinned FNDDS release, not a user's search history.
const staples = new Set([
  2707154,
  2707156,
  2707152,
  2707201, // eggs
  2705827,
  2705829,
  2705968,
  2705956,
  2706286,
  2706287, // meat and fish
  2708408,
  2708414,
  2708381,
  2707598,
  2707709,
  2708357, // grains
  2705418,
  2705419,
  2705424, // plain yogurt
]);
const stem = (word: string) =>
  word.length > 3 ? word.replace(/ies$/, "y").replace(/s$/, "") : word;
export function indexFoods(foods: Food[]) {
  return foods.map((food) => ({
    food,
    words: normalize(food.name).split(" ").map(stem),
  }));
}
export function searchFoods(
  index: ReturnType<typeof indexFoods>,
  query: string,
) {
  const text = normalize(query);
  if (text.length < 2) return [];
  const terms = text.split(" ").map(stem);
  return index
    .flatMap(({ food, words }) => {
      let rank = 0;
      for (const term of terms) {
        const i = words.findIndex((w) => w.startsWith(term));
        if (i < 0) return [];
        rank += i + (words[i] === term ? 0 : 3);
      }
      return [
        {
          food,
          score:
            (staples.has(food.id) && words.includes(terms[0]) ? -90 : 0) +
            rank * 10 +
            (food.name.endsWith(", raw") ? -8 : 0) +
            food.name.length +
            (words[0] === terms[0] ? 0 : 24) +
            (/\b(NS|NFS)\b|as ingredient/i.test(food.name) ? 50 : 0),
        },
      ];
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, 12)
    .map((r) => r.food);
}
export function portionLabel([label, g]: Portion, unit: Food["unit"] = "g") {
  if (unit === "ml")
    return label === "Milliliter" || label === "100 ml"
      ? label
      : label + " (" + Number(g.toFixed(2)) + " ml)";
  return label === "Gram" || label === "100 g"
    ? label
    : label + " (" + Number(g.toFixed(2)) + " g)";
}
export function describe({ food, portion, quantity }: Serving) {
  return (
    food.name +
    " · " +
    quantity +
    " × " +
    portionLabel(portion, food.unit) +
    (food.branded ? " [FDC " + food.id + "]" : "")
  );
}
export function totals(rows: Serving[]) {
  return nutrientKeys.map((_, i) =>
    rows.reduce(
      (sum, row) =>
        sum +
        (row.food.per100[i] * Number(row.quantity) * row.portion[1]) / 100,
      0,
    ),
  );
}
export function rounded(n: number, i: number) {
  return Number(n.toFixed(i === 0 ? 0 : 1));
}

// The existing meal schema stores one readable line per food. Only reopen
// exact catalog matches as servings, leaving all legacy and custom text alone.
export function readMeal(text: string, foods: Food[]) {
  const rows: Serving[] = [];
  const manual: string[] = [];
  for (const line of text.split("\n")) {
    const id = brandId(line);
    const match = displayFood(line).match(/^(.+) · ([0-9.]+) × (.+)$/);
    const food =
      match &&
      foods.find((f) =>
        id ? f.branded && f.id === id : !f.branded && f.name === match[1],
      );
    const portion =
      food &&
      portionsFor(food).find((p) => portionLabel(p, food.unit) === match[3]);
    if (food && portion && Number(match[2]) > 0)
      rows.push({ food, portion, quantity: match[2] });
    else manual.push(line);
  }
  return { rows, manual: manual.join("\n") };
}

export function brandId(line: string) {
  return Number(line.match(/ \[FDC (\d+)\](?: \[M [^\]]+\])?$/)?.[1]) || undefined;
}

export function displayFood(text: string) {
  return text
    .replace(/ \[M [^\]]+\]$/gm, "")
    .replace(/ \[FDC \d+\]$/gm, "");
}

export type MacrosTuple = [
  number | null,
  number | null,
  number | null,
  number | null,
];

export type MealItemEntry =
  | {
      id: string;
      kind: "serving";
      serving: Serving;
      overrideMacros?: MacrosTuple;
    }
  | {
      id: string;
      kind: "manual";
      name: string;
      macros: MacrosTuple;
    };

function parseMetaTag(line: string): MacrosTuple | undefined {
  const m = line.match(/ \[M ([^\]]+)\]$/);
  if (!m) return undefined;
  const parts = m[1].split("|").map((v) => (v === "" ? null : Number(v)));
  if (parts.length !== 4 || parts.some((n) => n !== null && !Number.isFinite(n)))
    return undefined;
  return parts as MacrosTuple;
}

function formatMetaTag(macros: MacrosTuple): string {
  if (macros.every((v) => v == null)) return "";
  return ` [M ${macros.map((v) => (v == null ? "" : String(v))).join("|")}]`;
}

export function stripMetaTag(line: string): string {
  return line.replace(/ \[M [^\]]+\]$/, "");
}

export function itemMacros(entry: MealItemEntry): MacrosTuple {
  if (entry.kind === "manual") return entry.macros;
  if (entry.overrideMacros) return entry.overrideMacros;
  const vals = totals([entry.serving]);
  return [
    rounded(vals[0], 0),
    rounded(vals[1], 1),
    rounded(vals[2], 1),
    rounded(vals[3], 1),
  ];
}

export function itemDisplayName(entry: MealItemEntry): string {
  return entry.kind === "manual" ? entry.name : entry.serving.food.name;
}

export function itemSubtitle(entry: MealItemEntry): string {
  if (entry.kind === "manual") return "";
  const { food, portion, quantity } = entry.serving;
  return `${quantity} × ${portionLabel(portion, food.unit)}`;
}

export function serializeMealItem(entry: MealItemEntry): string {
  if (entry.kind === "manual") {
    return `${entry.name.trim()}${formatMetaTag(entry.macros)}`;
  }
  return `${describe(entry.serving)}${
    entry.overrideMacros ? formatMetaTag(entry.overrideMacros) : ""
  }`;
}

export function serializeMealItems(
  entries: readonly MealItemEntry[],
  fallbackMacros?: MacrosTuple,
): {
  description: string | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
} {
  const description = entries
    .map(serializeMealItem)
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n");

  const sums: [number, number, number, number] = [0, 0, 0, 0];
  const hasAny = [false, false, false, false];

  for (const entry of entries) {
    const m = itemMacros(entry);
    for (let i = 0; i < 4; i += 1) {
      if (m[i] != null) {
        sums[i] += Number(m[i]);
        hasAny[i] = true;
      }
    }
  }

  const pick = (i: number) =>
    hasAny[i] ? rounded(sums[i], i) : (fallbackMacros?.[i] ?? null);

  return {
    description: description || null,
    calories: pick(0),
    protein: pick(1),
    carbs: pick(2),
    fat: pick(3),
  };
}

export function parseMealItems(
  meal: Partial<Pick<Meal, "description" | "calories" | "protein" | "carbs" | "fat">> | undefined,
  foods: Food[],
): MealItemEntry[] {
  const lines = (meal?.description ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line, idx) => {
    const meta = parseMetaTag(line);
    const cleanLine = stripMetaTag(line);
    const [serving] = readMeal(cleanLine, foods).rows;
    if (serving) {
      return {
        id: `srv-${serving.food.id}-${idx}`,
        kind: "serving" as const,
        serving,
        ...(meta ? { overrideMacros: meta } : {}),
      };
    }
    const singleLegacyMacros: MacrosTuple =
      meta ??
      (lines.length === 1
        ? [
            meal?.calories ?? null,
            meal?.protein ?? null,
            meal?.carbs ?? null,
            meal?.fat ?? null,
          ]
        : [null, null, null, null]);
    return {
      id: `man-${idx}-${cleanLine}`,
      kind: "manual" as const,
      name: displayFood(cleanLine),
      macros: singleLegacyMacros,
    };
  });
}

export function recentMeals(logs: DailyLog[], meals: Meal[], today: string) {
  const dates = new Map(
    logs.filter((l) => l.log_date <= today).map((l) => [l.id, l.log_date]),
  );
  return meals
    .filter((m) => dates.has(m.daily_log_id))
    .sort(
      (a, b) =>
        dates.get(b.daily_log_id)!.localeCompare(dates.get(a.daily_log_id)!) ||
        b.id - a.id,
    );
}
export type Recent = { key: string; name: string } & (
  | { serving: Serving }
  | { manual: Pick<Meal, "calories" | "protein" | "carbs" | "fat"> | null }
);
export function recentFoods(
  history: Meal[],
  foods: Food[],
  limit = 10,
) {
  const seen = new Set<string>();
  const recent: Recent[] = [];
  for (const meal of history) {
    const lines =
      meal.description
        ?.split("\n")
        .map((line) => line.trim())
        .filter(Boolean) ?? [];
    for (const rawLine of lines) {
      const meta = parseMetaTag(rawLine);
      const line = stripMetaTag(rawLine);
      const [serving] = readMeal(line, foods).rows;
      if (!serving && brandId(line)) continue;
      const cleanName = displayFood(line);
      const key = serving
        ? "food-" + serving.food.id
        : "manual-" + cleanName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      recent.push(
        serving
          ? { key, name: serving.food.name, serving }
          : {
              key,
              name: cleanName,
              manual: meta
                ? {
                    calories: meta[0],
                    protein: meta[1],
                    carbs: meta[2],
                    fat: meta[3],
                  }
                : lines.length === 1
                  ? meal
                  : null,
            },
      );
      if (recent.length === limit) return recent;
    }
  }
  return recent;
}

export function searchSavedFoods(saved: Recent[], query: string): Recent[] {
  const text = normalize(query);
  if (text.length < 2) return [];
  const terms = text.split(" ").map(stem);
  return saved
    .flatMap((item, order) => {
      const words = normalize(item.name).split(" ").map(stem);
      let rank = 0;
      for (const term of terms) {
        const i = words.findIndex((w) => w.startsWith(term));
        if (i < 0) return [];
        rank += i + (words[i] === term ? 0 : 3);
      }
      return [
        {
          item,
          score:
            rank * 10 +
            (words[0] === terms[0] ? 0 : 24) +
            ("manual" in item ? -5 : 0) +
            order * 0.01,
        },
      ];
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, 8)
    .map((r) => r.item);
}
