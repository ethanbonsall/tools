import test from "node:test";
import assert from "node:assert/strict";
import { dailyFields, dayView } from "../lib/healthEntry.ts";
import { logOverallEnergy, logOverallMood } from "../lib/health.ts";

const date = "2026-12-17";
const original = {
  id: 6,
  log_date: date,
  energy_morning: 2,
  energy_midday: 3,
  energy_night: 4,
  mood_overall: 2,
  sleep_hours: 7,
  weight: 155,
};
test("daily check-ins update one metric and leave historic readings intact", () => {
  assert.deepEqual(dailyFields({ kind: "Mood", value: 5 }), {
    mood_overall: 5,
  });
  const { day } = dayView(
    date,
    original,
    [],
    [],
    [
      { kind: "Mood", value: 5 },
      { kind: "Sleep", value: 465 },
    ],
  );
  assert.equal(logOverallMood(day), 5);
  assert.equal(day.sleep_hours, 7.75);
  assert.equal(logOverallEnergy(day), 3);
  assert.equal(original.sleep_hours, 7);
  assert.equal(
    logOverallEnergy({ ...day, ...dailyFields({ kind: "Energy", value: 4 }) }),
    4,
  );
});
test("new days do not prefill unlogged scores and clearing does not reveal old ratings", () => {
  const { day } = dayView(date, undefined, [], [], []);
  assert.equal(logOverallEnergy(day), null);
  assert.equal(logOverallMood(day), null);
  assert.equal(
    logOverallMood({
      ...original,
      mood_morning: 4,
      ...dailyFields({ kind: "Mood", value: null }),
    }),
    null,
  );
});
test("optimistic entries keep other meals and activities separate and roll back cleanly", () => {
  const meals = [
    { daily_log_id: 6, meal_type: "dinner" },
    { daily_log_id: 5, meal_type: "snack" },
  ];
  const exercises = [
    { daily_log_id: 6, id: 1 },
    { daily_log_id: 6, id: 2 },
  ];
  const updated = dayView(date, original, meals, exercises, [
    { kind: "Food", meal: { meal_type: "lunch", description: "Salad" } },
    { kind: "Exercise", remove: true, exercise: exercises[0] },
  ]);
  assert.deepEqual(
    updated.food.map((m) => m.meal_type),
    ["dinner", "lunch"],
  );
  assert.deepEqual(
    updated.activity.map((e) => e.id),
    [2],
  );
  assert.deepEqual(
    dayView(date, original, meals, exercises, []).activity,
    exercises,
  );
});
test("a confirmed activity replaces its optimistic copy during refresh", () => {
  const exercise = {
    activity_type: "Walk",
    duration_minutes: 30,
    sort_order: 0,
  };
  const row = { ...exercise, id: 4, daily_log_id: 6 };
  const pending = { kind: "Exercise", exercise: { ...exercise, id: -1 } };
  assert.deepEqual(dayView(date, original, [], [row], [pending]).activity, [
    row,
  ]);
});

test("daily notes update day.activity optimistically without clearing other fields", () => {
  const { day } = dayView(date, original, [], [], [
    { kind: "Notes", value: "Felt energized after lunch walk" },
  ]);
  assert.equal(day.activity, "Felt energized after lunch walk");
  assert.equal(day.weight, 155);
});
