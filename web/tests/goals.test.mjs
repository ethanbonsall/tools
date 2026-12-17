import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeGoal,
  orderedGoals,
  moveGoal,
  appendLog,
  canCheck,
  trackingFor,
  controlFor,
  sliderStep,
  period,
  progress,
  newSeries,
} from "../lib/goals.ts";
import { persistable } from "../lib/appCache.ts";
const goal = normalizeGoal({
  id: 1,
  goal_title: "Workouts",
  goal_num_val: 3,
  curr_num_value: 1,
  hit: false,
});
const sat = "2026-03-07",
  sun = "2026-03-08",
  mon = "2026-03-09";
const log = (g, day, amount, slot = null, event_id = String(g.logs.length)) =>
  appendLog(g, {
    series: g.series,
    event_id,
    logged_on: day,
    amount,
    slot,
    frequency: g.frequency,
  });
test("legacy one-time goals retain totals and completed status", () => {
  assert.equal(progress(goal, mon).current, 1);
  assert.equal(
    progress(normalizeGoal({ goal_num_val: 14, hit: true }), sun).done,
    true,
  );
  const more = log(goal, sat, 1, 3);
  assert.equal(progress(more, "2027-01-01").current, 2);
  assert.equal(progress(log(more, mon, -1, 1), mon).current, 1);
});
test("whole targets only, independent checkboxes, duplicate retries and undo", () => {
  assert.deepEqual([0, 1, 3, 7, 8, 1.5].map(canCheck), [
    false,
    true,
    true,
    true,
    false,
    false,
  ]);
  const g = { ...goal, initial: 0 };
  const third = log(g, sat, 1, 3);
  assert.deepEqual([...progress(third, sat).slots], [3]);
  assert.equal(log(third, sat, 1, 3, "0").logs.length, 1);
  assert.equal(progress(log(third, sat, 1, 3), sat).current, 1);
  assert.equal(progress(log(third, sat, -1, 3), sat).current, 0);
});
test("Sunday week boundary across DST and year boundaries keeps all history", () => {
  assert.equal(period("Weekly", "2027-01-01"), "2026-12-27");
  const weekly = log({ ...goal, frequency: "Weekly" }, sat, 1, 1);
  assert.equal(progress(weekly, sat).current, 1);
  assert.equal(progress(weekly, sun).current, 0);
  const next = log(weekly, sun, 1, 2);
  assert.equal(progress(next, mon).current, 1);
  assert.equal(next.logs.length, 2);
  assert.equal(progress(next, sat).slots.has(1), true);
});
test("daily decimals, corrections and tracking changes", () => {
  const daily = {
    ...goal,
    tracking: "Numeric progress",
    target_amount: 0.3,
    frequency: "Daily",
  };
  const g = log(log(daily, sun, 0.1), sun, 0.2);
  assert.equal(progress(g, sun).current, 0.3);
  assert.equal(progress(g, sun).done, true);
  assert.equal(progress(log(g, sun, -0.2), sun).current, 0.1);
  assert.equal(progress(g, mon).current, 0);
  assert.equal(newSeries(g, { ...g, target_amount: 2 }), false);
  assert.equal(newSeries(g, { ...g, unit: "miles" }), true);
  assert.equal(progress({ ...g, series: "next" }, sun).current, 0);
});
test("financial goal records are excluded from device persistence", () => {
  const allowed = (category) =>
    persistable(
      {
        queryKey: ["goals", "user", "tracking", category],
        state: { status: "success", dataUpdatedAt: Date.now() },
      },
      "user",
    );
  assert.equal(allowed("Personal"), true);
  assert.equal(allowed("Financial"), false);
});

test("automatic control boundaries and range precision", () => {
  assert.deepEqual([1, 7, 7.5, 8, 1000, 1000.01, 2000].map(controlFor), [
    "boxes",
    "boxes",
    "slider",
    "slider",
    "slider",
    "amount",
    "amount",
  ]);
  assert.equal(sliderStep(10, false), 1);
  assert.equal(sliderStep(0.125, false), 0.001);
  assert.equal(sliderStep(500, true), 0.01);
});
test("old checkbox records survive a switch to a slider and back", () => {
  const old = log({ ...goal, target_amount: 10 }, sun, 1, 9);
  const updated = { ...old, tracking: "Numeric progress" };
  assert.equal(newSeries(old, updated), false);
  assert.equal(progress(updated, sun).current, 2);
  const reduced = { ...old, target_amount: 7 };
  const remapped = progress(reduced, sun);
  assert.deepEqual([...remapped.slots], [1, 2]);
  assert.equal(
    progress(log(reduced, sun, -1, remapped.slotIds.get(2)), sun).current,
    1,
  );
  const smaller = { ...log(updated, sun, 3), target_amount: 7 };
  assert.equal(progress(smaller, sun).slots.size, 5);
  assert.equal(progress(log(smaller, sun, -1, 1), sun).current, 4);
});

test("default target and edits pick a control without resetting progress", () => {
  assert.deepEqual([1, 2, 7, 8, 1001].map(trackingFor), [
    "Completion only",
    "Checkboxes",
    "Checkboxes",
    "Numeric progress",
    "Numeric progress",
  ]);
  const single = { ...goal, target_amount: 1, tracking: trackingFor(1) };
  assert.equal(newSeries(single, goal), false);
  assert.equal(
    progress({ ...single, target_amount: 3, tracking: trackingFor(3) }, sun)
      .current,
    1,
  );
});
test("editing totals reconciles existing box positions and decimal increments", () => {
  const third = log({ ...goal, initial: 0 }, sun, 1, 3);
  const two = log(third, sun, 1);
  assert.deepEqual([...progress(two, sun).slots], [3, 1]);
  assert.equal(progress(log(two, sun, -2), sun).current, 0);
  const updated = log({ ...goal, target_amount: 400 }, sun, 49.25);
  assert.equal(progress(log(updated, sun, 1), sun).current, 51.25);
  assert.equal(progress(log(updated, sun, -1), sun).current, 49.25);
});
test("completion sinks a card and undo or a new day restores its custom spot", () => {
  const daily = { ...goal, frequency: "Daily", initial: 0, target_amount: 1 };
  const other = { ...goal, id: 2 };
  const last = { ...goal, id: 3 };
  const ids = (first, day) =>
    orderedGoals([last, other, first], [1, 3, 2], day).map(({ goal }) => goal.id);
  const done = log(daily, sat, 1, 1);
  assert.deepEqual(ids(done, sat), [3, 2, 1]);
  assert.deepEqual(ids(log(done, sat, -1, 1), sat), [1, 3, 2]);
  assert.deepEqual(ids(done, sun), [1, 3, 2]);
});

test("dragging reorders only visible peers, preserving hidden slots and dropping deleted ids", () => {
  const items = [-1, 6, 5, 4, 3, 2, 1].map(id => ({ ...goal, id }));
  const order = moveGoal(items, [1, 2, 3, 4, 5, 99], [1, 3, 5], 1, 5);
  assert.deepEqual(order, [6, 3, 2, 5, 4, 1]);
  assert.deepEqual(moveGoal(items, order, [3, 5, 1], 1, 3), [6, 1, 2, 3, 4, 5]);
});
