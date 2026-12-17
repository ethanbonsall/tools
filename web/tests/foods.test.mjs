import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  describe,
  indexFoods,
  portionsFor,
  readMeal,
  rounded,
  searchFoods,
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
