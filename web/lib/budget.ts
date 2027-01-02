import type { LedgerEntry } from "./financeView";
import type { UpcomingEvent } from "./finance";

import { z } from "./validation.mjs";
const amount = z.number().min(0).max(999999999.99);
const name = z.string().trim().min(1).max(100);
const optionalDate = z.union([z.iso.date(), z.literal("")]);
const paySchema = z
  .object({
    employer: name,
    salary: amount,
    start: optionalDate,
    first: optionalDate,
    net: amount,
    frequency: z.enum(["weekly", "biweekly", "twice", "monthly", "once"]),
  })
  .refine((p) => !!p.first === !!p.net && (!p.first || p.first >= p.start));
const holding = z.object({ name, amount });
export const planSchema = z.object({
  version: z.literal(1),
  cap: amount,
  reserve: amount,
  hiddenCategories: z.array(z.string()).optional(),
  limits: z.array(
    holding.extend({
      amount: amount.positive(),
      rollover: z.boolean(),
      since: z.iso.date(),
    }),
  ),
  income: z.array(paySchema),
  holdings: z.array(holding),
  expenses: z.array(
    holding.extend({ date: z.iso.date(), amount: amount.positive() }),
  ),
  edits: z.array(
    z.object({
      id: z.string(),
      category: name,
      exclude: z.boolean(),
      second: z.string().max(100),
      split: amount,
      refund: z.boolean(),
    }),
  ),
  merchants: z.array(z.object({ name: z.string(), category: name })),
});
export type Plan = z.infer<typeof planSchema>;
export type Pay = z.infer<typeof paySchema>;
export const blankPlan: Plan = {
  version: 1,
  cap: 0,
  reserve: 0,
  limits: [],
  income: [],
  holdings: [],
  expenses: [],
  edits: [],
  merchants: [],
};
const cents = (n: number) => Math.round(n * 100);
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
const day = 86400000;
const norm = (s: string) => s.trim().toLowerCase();
const monthEnd = (date: string, offset = 0) =>
  iso(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) + offset, 0));

// Anchor monthly dates to the first paycheck, even after a short February.
// Twice-monthly schedules use the 15th and final day after the explicit first check.
export function plannedEvents(plan: Plan, today: string): UpcomingEvent[] {
  const out: UpcomingEvent[] = [];
  const end = monthEnd(today, 18);
  plan.income.forEach((pay, i) => {
    if (!pay.first || !pay.net || pay.first < pay.start || pay.first > end)
      return;
    const push = (date: string) => {
      if (date > today && date >= pay.first && date <= end)
        out.push({
          key: "pay-" + i + "-" + date,
          name: pay.employer,
          date,
          amount: pay.net,
          is_income: true,
          source: "transaction",
          counterparty: null,
        });
    };
    if (pay.frequency === "once") {
      push(pay.first);
      return;
    }
    if (pay.frequency === "weekly" || pay.frequency === "biweekly") {
      const step = (pay.frequency === "weekly" ? 7 : 14) * day;
      const first = Date.parse(pay.first);
      for (
        let t =
          first +
          Math.max(0, Math.floor((Date.parse(today) - first) / step)) * step;
        t <= Date.parse(end);
        t += step
      )
        push(iso(t));
      return;
    }
    for (let m = 0; m <= 18; m++) {
      const last = monthEnd(today, m);
      const prefix = last.slice(0, 8);
      if (pay.frequency === "twice") {
        if (pay.first.startsWith(prefix)) push(pay.first);
        for (const d of [prefix + "15", last]) if (d > pay.first) push(d);
      } else push([prefix + pay.first.slice(-2), last].sort()[0]);
    }
  });
  plan.expenses.forEach((e, i) => {
    if (e.date > today)
      out.push({
        key: "planned-" + i,
        name: e.name,
        amount: e.amount,
        date: e.date,
        is_income: false,
        source: "transaction",
        counterparty: null,
      });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function allocate(rows: LedgerEntry[], plan: Plan) {
  const edits = new Map(plan.edits.map((e) => [e.id, e]));
  const rules = new Map(plan.merchants.map((e) => [norm(e.name), e.category]));
  return rows.flatMap((row) => {
    const edit = edits.get(row.id);
    const category =
      edit?.category || rules.get(norm(row.name)) || row.category;
    const item = {
      ...row,
      category,
      isPayment: row.isPayment || !!edit?.exclude,
    };
    if (
      row.isIncome &&
      !row.isPayment &&
      (edit?.refund ?? (row.source === "apple" || /\brefund\b/i.test(row.name)))
    )
      return [{ ...item, isIncome: false, amount: -row.amount }];
    if (
      !edit?.second ||
      edit.split <= 0 ||
      edit.split >= row.amount ||
      row.isIncome
    )
      return [item];
    return [
      {
        ...item,
        amount: (cents(row.amount) - cents(edit.split)) / 100,
        signedFlow: -(cents(row.amount) - cents(edit.split)) / 100,
      },
      {
        ...item,
        id: item.id + "-split",
        amount: edit.split,
        signedFlow: -edit.split,
        category: edit.second,
      },
    ];
  });
}

export function monthlyBudget(
  plan: Plan,
  ledger: LedgerEntry[],
  events: UpcomingEvent[],
  today: string,
  cash: number,
) {
  const start = today.slice(0, 8) + "01",
    end = monthEnd(today),
    prev = monthEnd(today, -1).slice(0, 8) + "01";
  const since = iso(Date.parse(today) - 89 * day);
  const elapsed = +today.slice(-2),
    days = +end.slice(-2);
  const buckets = new Map<
    string,
    { name: string; spent: number; prior: number; history: number }
  >();
  const bucket = (name: string) => {
    const key = norm(name);
    const v = buckets.get(key) ?? { name, spent: 0, prior: 0, history: 0 };
    buckets.set(key, v);
    return v;
  };
  let income = 0,
    spent = 0;
  const repeats = new Map<string, LedgerEntry[]>();
  for (const row of ledger) {
    if (
      row.isPayment ||
      row.pending ||
      row.currency !== "USD" ||
      row.date < since ||
      row.date > today
    )
      continue;
    const value = cents(row.amount);
    if (row.isIncome) {
      if (row.date >= start) income += value;
      continue;
    }
    const b = bucket(row.category || "General");
    b.history += value;
    if (row.date >= start) {
      spent += value;
      b.spent += value;
    } else if (row.date >= prev) b.prior += value;
    if (value > 0) {
      const key = norm(row.name) + "|" + value;
      const list = repeats.get(key) ?? [];
      list.push(row);
      repeats.set(key, list);
    }
  }
  for (const limit of plan.limits) bucket(limit.name);
  const categories = [...buckets.values()]
    .map((b) => {
      const limit = plan.limits.find((l) => norm(l.name) === norm(b.name));
      const carry =
        limit?.rollover && limit.since <= prev
          ? Math.max(0, cents(limit.amount) - b.prior)
          : 0;
      return {
        name: b.name,
        spent: b.spent / 100,
        estimated: Math.round((b.spent * days) / elapsed) / 100,
        suggestion: Math.max(0, Math.ceil(b.history / 3000) * 10),
        limit: limit ? (cents(limit.amount) + carry) / 100 : null,
        carry: carry / 100,
      };
    })
    .sort((a, b) => b.spent - a.spent);
  const future = events
    .filter((e) => !e.is_transfer && e.date > today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const next = future.find((e) => e.is_income);
  const through = next?.date && next.date <= end ? next.date : end;
  const month = future.filter((e) => e.date <= end);
  const payPeriods = month
    .filter((e) => e.is_income)
    .map((pay, index, pays) => {
      const until = pays[index + 1]?.date ?? end;
      const charges = month
        .filter((e) => !e.is_income && e.date > pay.date && e.date <= until)
        .reduce((total, e) => total + cents(e.amount), 0);
      return { pay, until, charges: charges / 100 };
    });
  const expected = month.reduce(
    (sum, e) => sum + (e.is_income ? cents(e.amount) : 0),
    0,
  );
  const bills = month.filter((e) => !e.is_income);
  const reserved = bills.reduce((sum, e) => sum + cents(e.amount), 0);
  const due = bills
    .filter((e) => e.date <= through)
    .reduce((sum, e) => sum + cents(e.amount), 0);
  const available = cents(cash) - due - cents(plan.reserve);
  const room = plan.cap > 0 ? cents(plan.cap) - spent - reserved : null;
  const repeat = [...repeats.values()]
    .filter((rows) => {
      rows.sort((a, b) => b.date.localeCompare(a.date));
      if (
        rows.length < 2 ||
        events.some((e) => norm(e.name) === norm(rows[0].name))
      )
        return false;
      const gap = (Date.parse(rows[0].date) - Date.parse(rows[1].date)) / day;
      return (
        gap >= 27 &&
        gap <= 32 &&
        Date.parse(today) - Date.parse(rows[0].date) <= 32 * day
      );
    })
    .map((rows) => rows[0]);
  return {
    categories,
    visibleCategories: categories.filter(
      (c) => c.limit !== null || !plan.hiddenCategories?.includes(norm(c.name)),
    ),
    payPeriods,
    repeat,
    income: income / 100,
    spent: spent / 100,
    expected: expected / 100,
    bills,
    next,
    through,
    due: due / 100,
    reserved: reserved / 100,
    room: room === null ? null : room / 100,
    available: available / 100,
    flexible: Math.max(0, Math.min(available, room ?? Infinity)) / 100,
    savingsRate:
      income > 0 ? Math.round(((income - spent) / income) * 100) : null,
    suggestedCap: categories.reduce((total, b) => total + b.suggestion, 0),
  };
}

export function withoutCategoryLimit(plan: Plan, category: string): Plan {
  return {
    ...plan,
    hiddenCategories: [
      ...new Set([...(plan.hiddenCategories ?? []), norm(category)]),
    ],
    limits: plan.limits.filter((l) => norm(l.name) !== norm(category)),
  };
}
