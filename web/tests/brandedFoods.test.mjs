import test from "node:test";
import assert from "node:assert/strict";
import { brandedMatches, productsById } from "../lib/brandedFoods.ts";
import {
  describe,
  displayFood,
  readMeal,
  portionsFor,
  totals,
  recentMeals,
  recentFoods,
} from "../lib/foods.ts";

test("brand search finds label servings and round-trips stored IDs", () => {
  const [food] = brandedMatches("chobani greek");
  assert.match(food.name, /chobani/i);
  assert.equal(food.branded, true);
  assert.ok(food.portions[0][1] > 0);
  const serving = { food, portion: food.portions[0], quantity: "1.5" };
  const text = describe(serving);
  assert.deepEqual(readMeal(text, productsById([food.id])).rows, [serving]);
  assert.ok(!displayFood(text).includes("FDC"));
  assert.equal(
    totals([serving])[0],
    (food.per100[0] * 1.5 * food.portions[0][1]) / 100,
  );
  assert.deepEqual(brandedMatches("a"), []);
});
test("liquid servings use volume without assuming mass", () => {
  const [drink] = brandedMatches("gatorade").filter((f) => f.unit === "ml");
  assert.ok(drink);
  assert.deepEqual(
    portionsFor(drink)
      .map((p) => p[0])
      .slice(-3),
    ["100 ml", "Milliliter", "Fluid ounce"],
  );
});
test("recents reuse the newest portion, ignore future meals and deduplicate", () => {
  const [food] = brandedMatches("oreo");
  const make = (quantity) =>
    describe({ food, portion: food.portions[0], quantity });
  const logs = [1, 2, 3].map((id) => ({ id, log_date: "2026-01-0" + id }));
  const history = recentMeals(
    logs,
    [
      { id: 3, daily_log_id: 3, description: "Future" },
      { id: 1, daily_log_id: 1, description: make("1") },
      { id: 2, daily_log_id: 2, description: make("2") + "\nCustom" },
    ],
    "2026-01-02",
  );
  const list = recentFoods(history, [food]);
  assert.equal(list.length, 2);
  assert.equal(list[0].serving.quantity, "2");
  assert.equal(list[1].manual, null);
  assert.deepEqual(recentFoods([], [food]), []);
});
