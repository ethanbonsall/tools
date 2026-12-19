import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activityId,
  activitySignals,
  suggestedAmount,
} from "../lib/progressMatches.ts";

const today = "2026-12-19";
const pay = {
  name: "Payroll",
  account: "Checking",
  date: today,
  amount: 500,
  isIncome: true,
  source: "plaid",
  currency: "USD",
};
const goal = {
  goal_title: "Gym workouts",
  category: "Personal",
  unit: "workouts",
};
test("only settled recent payroll is offered and the user chooses the savings amount", () => {
  const signals = activitySignals(
    today,
    [],
    [],
    [
      pay,
      { ...pay, pending: true },
      { ...pay, isPayment: true },
      { ...pay, date: "2026-11-01" },
      { ...pay, name: "Refund" },
    ],
  );
  assert.equal(signals.length, 1);
  assert.equal(suggestedAmount(signals[0], goal), null);
  assert.equal(
    suggestedAmount(signals[0], {
      goal_title: "Emergency fund",
      category: "Financial",
      unit: "USD",
    }),
    0,
  );
});
test("task and workout matches distinguish minutes, units and repeat approvals", async () => {
  const [task, exercise] = activitySignals(
    today,
    [
      { id: 3, completed: true, title: "Gym", task_date: today },
      { id: 2, completed: false, task_date: today },
    ],
    [{ id: 3, activity_type: "Running", duration_minutes: 40 }],
    [],
  );
  assert.equal(suggestedAmount(task, goal), 1);
  assert.equal(suggestedAmount(exercise, goal), 1);
  assert.equal(suggestedAmount(exercise, { ...goal, unit: "minutes" }), 40);
  assert.equal(suggestedAmount(exercise, { ...goal, unit: "miles" }), null);
  assert.equal(await activityId("a", task), await activityId("a", task));
  assert.notEqual(await activityId("a", task), await activityId("b", task));
  assert.notEqual(await activityId("a", task), await activityId("a", exercise));
});
