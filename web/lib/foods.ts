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
  return Number(line.match(/ \[FDC (\d+)\]$/)?.[1]) || undefined;
}
export function displayFood(text: string) {
  return text.replace(/ \[FDC \d+\]$/gm, "");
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
  | { manual: Meal | null }
);
export function recentFoods(history: Meal[], foods: Food[]) {
  const seen = new Set<string>();
  const recent: Recent[] = [];
  for (const meal of history) {
    const lines =
      meal.description
        ?.split("\n")
        .map((line) => line.trim())
        .filter(Boolean) ?? [];
    for (const line of lines) {
      const [serving] = readMeal(line, foods).rows;
      if (!serving && brandId(line)) continue;
      const key = serving
        ? "food-" + serving.food.id
        : "manual-" + line.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      // Old multi-item meals only have totals for the whole meal.
      recent.push(
        serving
          ? { key, name: serving.food.name, serving }
          : { key, name: line, manual: lines.length === 1 ? meal : null },
      );
      if (recent.length === 10) return recent;
    }
  }
  return recent;
}
