import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  describe,
  displayFood,
  indexFoods,
  itemDisplayName,
  itemMacros,
  parseMealItems,
  portionsFor,
  readMeal,
  recentFoods,
  rounded,
  searchFoods,
  searchSavedFoods,
  serializeMealItems,
  totals,
} from "../lib/foods.ts";
const foods = JSON.parse(
  readFileSync(new URL("../public/foods-fndds-2024.json", import.meta.url)),
);
const index = indexFoods(foods);
const banana = searchFoods(index, "bananas")[0];
test("food search handles plurals, out of order words and incomplete matches", () => {
  assert.match(searchFoods(index, "chicken")[0].name, /^Chicken breast/);
  assert.equal(searchFoods(index, "blueberry")[0].name, "Blueberries, raw");
  assert.equal(banana.name, "Banana, raw");
  assert.match(
    searchFoods(index, "grilled chicken bre")[0].name,
    /chicken breast, grilled/i,
  );
  assert.deepEqual(searchFoods(index, "  "), []);
  assert.deepEqual(searchFoods(index, "zzzxxxyyy"), []);
});
test("catalog measurements are valid", () => {
  assert.equal(new Set(foods.map((f) => f.id)).size, foods.length);
  assert.ok(
    foods.every(
      (f) =>
        f.per100.length === 4 &&
        f.per100.every((n) => Number.isFinite(n) && n >= 0) &&
        portionsFor(f).every(([label, g]) => label && g > 0),
    ),
  );
});
test("nutrition scales with portions, grams, ounces and fractions before rounding", () => {
  const row = { food: banana, portion: banana.portions[0], quantity: "0.5" };
  assert.deepEqual(totals([row]).map(rounded), [61, 0.5, 14.3, 0.2]);
  const grams = { ...row, portion: ["Gram", 1], quantity: "37" };
  assert.deepEqual(totals([row, grams]).map(rounded), [97, 0.7, 22.7, 0.3]);
  assert.equal(
    totals([
      { ...row, quantity: "1", portion: portionsFor(banana).at(-1) },
    ]).map(rounded)[0],
    27,
  );
});
test("saved serving descriptions reopen with editable portions and preserve manual lines", () => {
  const row = { food: banana, portion: banana.portions[0], quantity: "1.5" };
  const description = describe(row) + "\nHomemade cereal";
  assert.deepEqual(readMeal(description, foods), {
    rows: [row],
    manual: "Homemade cereal",
  });
  assert.deepEqual(readMeal(description, []), {
    rows: [],
    manual: description,
  });
});

test("multi-item meals serialize and parse individual catalog and manual item nutrition", () => {
  const bananaRow = { food: banana, portion: banana.portions[0], quantity: "1" };
  const [bCal, bPro] = totals([bananaRow]).map(rounded);
  const items = [
    { id: "1", kind: "serving", serving: bananaRow },
    { id: "2", kind: "manual", name: "Protein coffee", macros: [140, 20, 4, 3] },
  ];
  const saved = serializeMealItems(items);
  assert.equal(saved.calories, bCal + 140);
  assert.equal(saved.protein, rounded(bPro + 20, 1));
  assert.equal(
    displayFood(saved.description),
    `${displayFood(describe(bananaRow))}\nProtein coffee`,
  );

  const parsed = parseMealItems(saved, foods);
  assert.equal(parsed.length, 2);
  assert.equal(itemDisplayName(parsed[0]), banana.name);
  assert.equal(itemMacros(parsed[0])[0], bCal);
  assert.equal(itemDisplayName(parsed[1]), "Protein coffee");
  assert.deepEqual(itemMacros(parsed[1]), [140, 20, 4, 3]);

  const recent = recentFoods([{ ...saved, id: 9, daily_log_id: 1, meal_type: "breakfast", energy: null }], foods);
  const manualRecent = recent.find((r) => r.name === "Protein coffee");
  assert.equal(manualRecent && "manual" in manualRecent && manualRecent.manual?.calories, 140);
});

test("user-added manual foods beyond 10 recent entries remain searchable", () => {
  const meals = Array.from({ length: 12 }, (_, i) => ({
    id: 12 - i,
    daily_log_id: 1,
    meal_type: "lunch",
    description: i === 11 ? "Chalupa Supreme [M 360|13|31|21]" : `Meal ${i} [M 200|10|20|5]`,
    calories: i === 11 ? 360 : 200,
    protein: i === 11 ? 13 : 10,
    carbs: i === 11 ? 31 : 20,
    fat: i === 11 ? 21 : 5,
    energy: null,
  }));
  assert.equal(recentFoods(meals, foods).some((r) => r.name === "Chalupa Supreme"), false);
  const all = recentFoods(meals, foods, Infinity);
  const matches = searchSavedFoods(all, "chalupa");
  assert.equal(matches.length, 1);
  assert.equal(matches[0].name, "Chalupa Supreme");
  assert.equal("manual" in matches[0] && matches[0].manual?.calories, 360);
  assert.equal(searchSavedFoods(all, "supreme").length, 1);
  assert.equal(searchSavedFoods(all, "c").length, 0);
});
