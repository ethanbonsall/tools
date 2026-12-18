import { test } from "node:test";
import assert from "node:assert/strict";
import {
  listUpcomingEvents,
  ruleFlow,
  withProjectedBalances,
} from "../lib/finance.ts";
import {
  buildCategoryBreakdown,
  buildDailyCashflow,
  buildUnifiedLedger,
  computeAppleCardState,
  dedupeAppleImports,
  summarizeAccounts,
} from "../lib/financeView.ts";

test("Apple Card Date of Truth keeps pre/on-truth rows historical and adds/subtracts post-truth rows", () => {
  const appleAccount = {
    id: 5,
    created_at: "2026-12-17T00:00:00Z",
    user_id: "u1",
    name: "Apple Card",
    account_type: "debt",
    starting_balance: 500,
  };
  const profile = {
    user_id: "u1",
    onboarded_at: null,
    last_expense_prompt_date: "2026-12-17",
  };
  const appleTxs = [
    {
      id: 1,
      created_at: "",
      user_id: "u1",
      name: "Old Coffee",
      amount: 12,
      date: "2026-12-16",
      account_id: 5,
      counterparty: "Purchase",
      is_income: false,
      recurring_rule_id: null,
      category: "Food",
      detached: true,
    },
    {
      id: 2,
      created_at: "",
      user_id: "u1",
      name: "Truth Day Lunch",
      amount: 25,
      date: "2026-12-17",
      account_id: 5,
      counterparty: "Purchase",
      is_income: false,
      recurring_rule_id: null,
      category: "Food",
      detached: true,
    },
    {
      id: 3,
      created_at: "",
      user_id: "u1",
      name: "Flight Upgrade",
      amount: 45.5,
      date: "2026-12-18",
      account_id: 5,
      counterparty: "Purchase",
      is_income: false,
      recurring_rule_id: null,
      category: "Travel",
      detached: true,
    },
    {
      id: 4,
      created_at: "",
      user_id: "u1",
      name: "Apple Card Payment",
      amount: 120,
      date: "2026-12-19",
      account_id: 5,
      counterparty: "Payment",
      is_income: true,
      recurring_rule_id: null,
      category: "Payment",
      detached: true,
    },
  ];

  const state = computeAppleCardState(appleAccount, profile, appleTxs);
  assert.equal(state.truthDate, "2026-12-17");
  assert.equal(state.truthBalance, 500);
  assert.equal(state.postTruthCount, 2);
  assert.equal(state.postTruthDelta, -74.5);
  assert.equal(state.currentBalance, 425.5);
});

test("dedupeAppleImports preserves duplicate same-day charges once and skips overlapping re-imports", () => {
  const existing = [
    {
      id: 10,
      created_at: "",
      user_id: "u1",
      name: "Cafe",
      amount: 4.5,
      date: "2026-12-18",
      account_id: 5,
      counterparty: null,
      is_income: false,
      recurring_rule_id: null,
      category: "Food",
      detached: true,
    },
  ];
  const incoming = [
    {
      date: "2026-12-18",
      name: "Cafe",
      amount: 4.5,
      currency: "USD",
      pending: false,
      account: "Apple Card",
    },
    {
      date: "2026-12-18",
      name: "Cafe",
      amount: 4.5,
      currency: "USD",
      pending: false,
      account: "Apple Card",
    },
    {
      date: "2026-12-19",
      name: "Grocery",
      amount: 64.1,
      currency: "USD",
      pending: false,
      account: "Apple Card",
    },
  ];

  const toInsert = dedupeAppleImports(incoming, existing);
  assert.equal(toInsert.length, 2);
  assert.equal(toInsert[0].name, "Cafe");
  assert.equal(toInsert[1].name, "Grocery");
});

test("summarizeAccounts, cashflow charts, and forward projections work together cleanly", () => {
  const banks = [
    {
      id: "b1",
      name: "Chase",
      status: "ok",
      accounts: [
        {
          name: "Checking",
          mask: "1111",
          kind: "depository",
          balance: 3000,
          currency: "USD",
        },
        {
          name: "Sapphire",
          mask: "2222",
          kind: "credit",
          balance: 250,
          currency: "USD",
        },
      ],
      transactions: [
        {
          date: "2026-12-16",
          name: "Employer Direct Deposit",
          amount: -2000,
          currency: "USD",
          pending: false,
          account: "Checking",
        },
        {
          date: "2026-12-17",
          name: "Whole Foods",
          amount: 120,
          currency: "USD",
          pending: false,
          account: "Sapphire",
          category: "Groceries",
        },
      ],
    },
  ];
  const appleState = {
    configured: true,
    truthDate: "2026-12-17",
    truthBalance: 500,
    postTruthDelta: 0,
    postTruthCount: 0,
    currentBalance: 500,
  };

  const summary = summarizeAccounts(banks, appleState);
  assert.equal(summary.cashTotal, 3000);
  assert.equal(summary.debtTotal, 750);
  assert.equal(summary.netBalance, 2250);

  const ledger = buildUnifiedLedger(banks, []);
  const cashflow = buildDailyCashflow(ledger, 14, "2026-12-17");
  assert.equal(cashflow.totalIncome, 2000);
  assert.equal(cashflow.totalSpending, 120);
  assert.equal(cashflow.netCashflow, 1880);

  const slices = buildCategoryBreakdown(ledger, 14, "2026-12-17");
  assert.equal(slices[0].label, "Groceries");
  assert.equal(slices[0].pct, 100);

  const rules = [
    {
      id: 1,
      created_at: "",
      user_id: "u1",
      name: "Paycheck",
      amount: 2000,
      is_income: true,
      category: "income",
      interval_every: 2,
      interval_unit: "weeks",
      start_date: "2026-12-18",
      end_date: null,
      account_id: null,
      to_account_id: null,
      counterparty: "Acme",
      last_materialized_date: null,
      skip_dates: null,
    },
    {
      id: 2,
      created_at: "",
      user_id: "u1",
      name: "Rent",
      amount: 1500,
      is_income: false,
      category: "recurring",
      interval_every: 1,
      interval_unit: "months",
      start_date: "2026-12-20",
      end_date: null,
      account_id: null,
      to_account_id: null,
      counterparty: "Landlord",
      last_materialized_date: null,
      skip_dates: null,
    },
  ];
  assert.equal(ruleFlow(rules[0]), "income");
  assert.equal(ruleFlow(rules[1]), "expense");

  const upcoming = withProjectedBalances(
    listUpcomingEvents(rules, [], "2026-12-17", 1),
    summary.netBalance,
  );
  assert.equal(upcoming[0].name, "Paycheck");
  assert.equal(upcoming[0].balance_after, 4250);
  assert.equal(upcoming[1].name, "Rent");
  assert.equal(upcoming[1].balance_after, 2750);
});

test("Plaid balances and posted spending replace earlier snapshots without counting transfers, pending or foreign transactions", () => {
  const tx = {
    name: "Cafe",
    date: "2026-12-01",
    amount: 12.25,
    account: "Checking",
    currency: "USD",
    pending: false,
  };
  const bank = {
    name: "Example",
    id: "a",
    status: "ok",
    accounts: [
      { kind: "depository", balance: 90, currency: "USD" },
      { kind: "credit", balance: -5, currency: "USD" },
      { kind: "credit", balance: 25, currency: "USD" },
      { kind: "depository", balance: 500, currency: "EUR" },
    ],
    transactions: [
      tx,
      { ...tx, pending: true },
      { ...tx, excluded: true },
      { ...tx, currency: "EUR" },
      { ...tx, amount: -100 },
    ],
  };
  const ledger = buildUnifiedLedger([bank], []);
  const summary = summarizeAccounts([bank], { configured: false });
  assert.equal(summary.netBalance, 70);
  const flow = buildDailyCashflow(ledger, 31, "2026-12-31");
  assert.equal(flow.totalSpending, 12.25);
  assert.equal(flow.totalIncome, 100);
  assert.equal(
    buildCategoryBreakdown(ledger, 31, "2026-12-31")[0].total,
    12.25,
  );
  assert.equal(
    buildDailyCashflow(
      buildUnifiedLedger(
        [{ ...bank, transactions: [{ ...tx, amount: 15 }] }],
        [],
      ),
      31,
      "2026-12-31",
    ).totalSpending,
    15,
  );
});

test("manual loans, cards and savings affect net balance once and ignore legacy rows", async () => {
  const { accountType, adjustedBalance } = await import("../lib/finance.ts");
  const accounts = [
    ["student", 1000],
    ["savings", 2000],
    ["card", 25],
    ["mortgage", 650],
    ["auto", 200],
    ["loan", 30],
    ["cash", 80],
    ["checking", 50],
    [null, 9876],
  ].map(([manual_kind, starting_balance], id) => ({
    id,
    manual_kind,
    starting_balance,
    account_type: accountType(manual_kind),
    name: "Account " + id,
  }));
  const totals = summarizeAccounts(
    [],
    { configured: true, currentBalance: 20 },
    accounts,
  );
  assert.equal(totals.cashTotal, 2130);
  assert.equal(totals.debtTotal, 1925);
  assert.equal(totals.netBalance, 205);
  assert.equal(totals.items.length, 9);
  assert.equal(adjustedBalance(1000, 35.99, "subtract"), 964.01);
  assert.equal(adjustedBalance(0.1, 0.2, "add"), 0.3);
  assert.equal(adjustedBalance(1000, 0, "set"), 0);
  assert.throws(() => adjustedBalance(1000, -30, "subtract"));
  assert.throws(() => adjustedBalance(1000, Infinity, "add"));
});
