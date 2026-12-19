import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allocate,
  blankPlan,
  planSchema,
  monthlyBudget,
  plannedEvents,
  withoutCategoryLimit,
} from "../lib/budget.ts";
import { summarizeAccounts } from "../lib/financeView.ts";

const pay = {
  employer: "Example",
  start: "2027-06-28",
  salary: 95000,
  net: 2000,
  first: "2027-07-09",
  frequency: "biweekly",
};
const plan = {
  ...blankPlan,
  cap: 600,
  reserve: 100,
  income: [pay],
  expenses: [{ name: "Move", amount: 250, date: "2027-06-29" }],
};
const tx = {
  id: "a",
  name: "Market",
  amount: 32.25,
  date: "2027-06-04",
  currency: "USD",
  category: "Food",
  source: "plaid",
  isIncome: false,
};
test("a future start, annual salary and first payday are independent of available cash", () => {
  const today = "2027-06-05";
  const events = plannedEvents(plan, today);
  const b = monthlyBudget(plan, [], events, today, 500);
  assert.equal(b.flexible, 150);
  assert.equal(b.expected, 0);
  assert.equal(b.income, 0);
  assert.equal(b.savingsRate, null);
  assert.equal(b.next.date, "2027-07-09");
  assert.equal(b.through, "2027-06-30");
  assert.equal(events[2].date, "2027-07-23");
  assert.equal(
    plannedEvents({ ...plan, income: [{ ...pay, net: 0 }] }, today).length,
    1,
  );
});
test("cash, remaining cap and upcoming bills constrain spending without double subtraction", () => {
  const today = "2027-06-04";
  const events = [
    { date: "2027-06-20", amount: 400 },
    { date: "2027-06-10", amount: 1800, is_income: true },
    { date: "2027-06-08", amount: 100 },
    { date: "2027-06-05", amount: 900, is_transfer: true },
  ];
  const b = monthlyBudget(
    plan,
    [
      tx,
      { ...tx, pending: true },
      { ...tx, isPayment: true },
      { ...tx, currency: "EUR" },
    ],
    events,
    today,
    5000,
  );
  assert.equal(b.due, 100);
  assert.equal(b.reserved, 500);
  assert.equal(b.flexible, 67.75);
  assert.equal(b.expected, 1800);
  assert.equal(b.spent, 32.25);
  assert.equal(monthlyBudget(plan, [tx], events, today, 50).flexible, 0);
});
test("monthly and twice-monthly pay remain anchored through leap years", () => {
  const p = { ...pay, first: "2028-01-31", frequency: "monthly" };
  const dates = (frequency) =>
    plannedEvents(
      { ...blankPlan, income: [{ ...p, frequency }] },
      "2028-01-01",
    ).map((e) => e.date);
  assert.deepEqual(dates("monthly").slice(0, 3), [
    "2028-01-31",
    "2028-02-29",
    "2028-03-31",
  ]);
  assert.deepEqual(dates("twice").slice(0, 4), [
    "2028-01-31",
    "2028-02-15",
    "2028-02-29",
    "2028-03-15",
  ]);
});
test("merchant rules, individual splits, refunds and exclusions reconcile to the cent", () => {
  const config = {
    ...blankPlan,
    merchants: [{ name: "market", category: "Shopping" }],
    edits: [
      { id: "a", category: "Food", second: "Pets", split: 12.12 },
      { id: "b", exclude: true },
    ],
  };
  const ledger = allocate(
    [
      tx,
      { ...tx, id: "b" },
      { ...tx, id: "c" },
      { ...tx, id: "d", name: "Market refund", isIncome: true, amount: 3 },
    ],
    config,
  );
  const b = monthlyBudget(config, ledger, [], "2027-06-10", 100);
  assert.equal(b.spent, 61.5);
  assert.equal(b.income, 0);
  assert.deepEqual(
    b.categories.map((c) => [c.name, c.spent]),
    [
      ["Shopping", 32.25],
      ["Food", 17.13],
      ["Pets", 12.12],
    ],
  );
});
test("only the prior unused base allowance rolls over and suggested bills require confirmation", () => {
  const p = {
    ...blankPlan,
    limits: [
      { name: "Food", amount: 100, since: "2027-05-01", rollover: true },
    ],
  };
  const b = monthlyBudget(
    p,
    [tx, { ...tx, date: "2027-05-04" }],
    [],
    "2027-06-06",
    100,
  );
  assert.equal(b.categories[0].limit, 167.75);
  assert.equal(b.repeat.length, 1);
  assert.equal(b.reserved, 0);
  assert.equal(
    monthlyBudget(p, [], [], "2027-05-05", 100).categories[0].limit,
    100,
  );
});
test("investments and student debt affect net worth but not liquid cash", () => {
  const summary = summarizeAccounts(
    [
      {
        accounts: [
          { kind: "investment", balance: 400, currency: "USD" },
          { kind: "depository", balance: 80, currency: "USD" },
        ],
      },
    ],
    { configured: false },
    [{ manual_kind: "student", starting_balance: 125, account_type: "debt" }],
  );
  assert.equal(summary.cashTotal, 80);
  assert.equal(summary.invested, 400);
  assert.equal(summary.netBalance, 355);
});

test("removing a limit clears its rollover while retaining spending and other budgets", () => {
  const food = {
    name: "Food",
    amount: 80,
    since: "2027-05-01",
    rollover: true,
  };
  const travel = { ...food, name: "Travel" };
  const original = { ...plan, limits: [food, travel] };
  const result = withoutCategoryLimit(original, "food");
  assert.deepEqual(result, {
    ...original,
    hiddenCategories: ["food"],
    limits: [travel],
  });
  assert.deepEqual(
    monthlyBudget(result, [tx], [], "2027-06-10", 500).visibleCategories.map(
      (c) => c.name,
    ),
    ["Travel"],
  );
  const report = monthlyBudget(result, [tx], [], "2027-06-10", 500);
  const row = report.categories.find((c) => c.name === "Food");
  assert.equal(row.limit, null);
  assert.equal(row.carry, 0);
  assert.equal(row.spent, tx.amount);
  assert.equal(original.limits.length, 2);
});

test("deleting a spending suggestion survives a plan reload and leaves spending intact", () => {
  const before = monthlyBudget(blankPlan, [tx], [], "2027-06-10", 500);
  assert.equal(before.visibleCategories.length, 1);
  const saved = planSchema.parse(
    JSON.parse(JSON.stringify(withoutCategoryLimit(blankPlan, " Food "))),
  );
  const after = monthlyBudget(saved, [tx], [], "2027-06-10", 500);
  assert.deepEqual(after.visibleCategories, []);
  assert.equal(after.spent, before.spent);
  assert.equal(after.suggestedCap, before.suggestedCap);
  const restored = {
    ...saved,
    limits: [
      { name: "Food", amount: 100, rollover: false, since: "2027-06-01" },
    ],
  };
  assert.equal(
    monthlyBudget(restored, [tx], [], "2027-06-10", 500).visibleCategories
      .length,
    1,
  );
});
