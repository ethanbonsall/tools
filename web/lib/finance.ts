export const manualKinds = {
  student: "Student loan",
  auto: "Auto loan",
  mortgage: "Mortgage",
  loan: "Other loan",
  card: "Credit card",
  checking: "Checking",
  savings: "Savings",
  cash: "Cash",
} as const;
export type ManualKind = keyof typeof manualKinds;

export function accountType(kind: ManualKind) {
  return kind === "checking" || kind === "savings" || kind === "cash"
    ? "bank"
    : "debt";
}

export function adjustedBalance(
  current: number,
  amount: number,
  mode: "set" | "add" | "subtract",
) {
  const before = Math.round(current * 100);
  const cents = Math.round(amount * 100);
  const after =
    mode === "set" ? cents : before + (mode === "add" ? cents : -cents);
  if (
    !Number.isSafeInteger(after) ||
    Math.abs(after) > 9999999999999 ||
    (mode !== "set" && cents <= 0)
  )
    throw Error("Invalid amount");
  return after / 100;
}

export type Account = {
  id: number;
  created_at: string;
  user_id: string;
  name: string;
  account_type: "bank" | "debt";
  starting_balance: number;
  manual_kind?: ManualKind | null;
};

export type RecurringRule = {
  id: number;
  created_at: string;
  user_id: string;
  name: string;
  amount: number;
  is_income: boolean;
  category: string | null;
  interval_every: number;
  interval_unit: "days" | "weeks" | "months" | "years";
  start_date: string;
  end_date: string | null;
  /** Source account (money taken from). */
  account_id: number | null;
  /** Destination account (money added to). */
  to_account_id: number | null;
  counterparty: string | null;
  last_materialized_date: string | null;
  skip_dates: string[] | null;
};

/** Resolve from/to accounts, including legacy income stored only on account_id. */
export function ruleAccounts(rule: RecurringRule): {
  fromId: number | null;
  toId: number | null;
} {
  if (rule.to_account_id != null) {
    return { fromId: rule.account_id, toId: rule.to_account_id };
  }
  if (rule.is_income && rule.account_id != null) {
    return { fromId: null, toId: rule.account_id };
  }
  return { fromId: rule.account_id, toId: null };
}

export function ruleFlow(
  rule: RecurringRule
): "income" | "expense" | "transfer" {
  const { fromId, toId } = ruleAccounts(rule);
  if (fromId != null && toId != null) return "transfer";
  if (rule.is_income || (toId != null && fromId == null)) return "income";
  return "expense";
}

export type Transaction = {
  id: number;
  created_at: string;
  user_id: string;
  name: string;
  amount: number;
  date: string;
  account_id: number | null;
  counterparty: string | null;
  is_income: boolean;
  recurring_rule_id: number | null;
  category: string | null;
  /** User-edited occurrence — not updated when the parent rule changes. */
  detached: boolean;
};

export type FinanceProfile = {
  user_id: string;
  onboarded_at: string | null;
  last_expense_prompt_date: string | null;
};

export function toISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatMoney(n: number) {
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (n < 0) return `-$${formatted}`;
  return `$${formatted}`;
}

export function addInterval(
  dateStr: string,
  every: number,
  unit: RecurringRule["interval_unit"]
): string {
  const d = new Date(dateStr + "T12:00:00");
  if (unit === "days") d.setDate(d.getDate() + every);
  else if (unit === "weeks") d.setDate(d.getDate() + every * 7);
  else if (unit === "months") d.setMonth(d.getMonth() + every);
  else d.setFullYear(d.getFullYear() + every);
  return toISODate(d);
}

export type UpcomingEvent = {
  key: string;
  date: string;
  name: string;
  amount: number;
  is_income: boolean;
  /** Transfer between accounts — does not change net worth. */
  is_transfer?: boolean;
  counterparty: string | null;
  source: "recurring" | "transaction";
  rule_id?: number;
  tx_id?: number;
  /** True when this occurrence was user-edited (detached from rule updates). */
  amount_overridden?: boolean;
  balance_after?: number;
};

function skipSet(rule: RecurringRule): Set<string> {
  return new Set((rule.skip_dates ?? []).map((d) => d.slice(0, 10)));
}

/** Next occurrence strictly after `after` (YYYY-MM-DD), based on start_date schedule. */
export function nextOccurrenceAfter(
  rule: RecurringRule,
  after: string
): string | null {
  let cursor = rule.start_date;
  let guard = 0;
  while (cursor <= after && guard < 2000) {
    cursor = addInterval(cursor, rule.interval_every, rule.interval_unit);
    guard += 1;
  }
  if (rule.end_date && cursor > rule.end_date) return null;
  if (cursor <= after) return null;
  return cursor;
}

/** Upcoming charges/income from recurring rules + future one-off transactions. */
export function listUpcomingEvents(
  rules: RecurringRule[],
  txs: Transaction[],
  today = toISODate(),
  horizonMonths = 18
): UpcomingEvent[] {
  const end = addInterval(today, horizonMonths, "months");
  const events: UpcomingEvent[] = [];
  const seenTxIds = new Set<number>();

  const txByRuleDate = new Map<string, Transaction>();
  for (const tx of txs) {
    if (tx.recurring_rule_id == null) continue;
    txByRuleDate.set(`${tx.recurring_rule_id}:${tx.date}`, tx);
  }

  for (const rule of rules) {
    if (rule.end_date && rule.end_date < today) continue;
    const skips = skipSet(rule);
    let next = nextOccurrenceAfter(rule, today);
    if (!next) continue;

    let cursor: string | null = next;
    let guard = 0;
    while (cursor && cursor <= end && guard < 200) {
      if (rule.end_date && cursor > rule.end_date) break;
      if (!skips.has(cursor)) {
        const override = txByRuleDate.get(`${rule.id}:${cursor}`);
        // Detached overrides keep their own fields forever; non-detached
        // (auto-materialized) still display stored values for that date.
        if (override) {
          seenTxIds.add(override.id);
          events.push({
            key: `rule-${rule.id}-${cursor}`,
            date: cursor,
            name: override.name,
            amount: Number(override.amount) || 0,
            is_income: override.is_income,
            is_transfer: false,
            counterparty: override.counterparty,
            source: "recurring",
            rule_id: rule.id,
            tx_id: override.id,
            amount_overridden: Boolean(override.detached),
          });
        } else {
          const flow = ruleFlow(rule);
          events.push({
            key: `rule-${rule.id}-${cursor}`,
            date: cursor,
            name: rule.name,
            amount: Number(rule.amount) || 0,
            is_income: flow === "income",
            is_transfer: flow === "transfer",
            counterparty: rule.counterparty,
            source: "recurring",
            rule_id: rule.id,
            amount_overridden: false,
          });
        }
      }
      cursor = addInterval(cursor, rule.interval_every, rule.interval_unit);
      guard += 1;
    }
  }

  // Detached overrides moved off the rule schedule still show as upcoming
  for (const tx of txs) {
    if (tx.date <= today) continue;
    if (tx.recurring_rule_id == null) continue;
    if (seenTxIds.has(tx.id)) continue;
    if (!tx.detached) continue;
    events.push({
      key: `tx-detached-${tx.id}`,
      date: tx.date,
      name: tx.name,
      amount: Number(tx.amount) || 0,
      is_income: tx.is_income,
      counterparty: tx.counterparty,
      source: "recurring",
      rule_id: tx.recurring_rule_id,
      tx_id: tx.id,
      amount_overridden: true,
    });
  }

  for (const tx of txs) {
    if (tx.date <= today) continue;
    if (tx.recurring_rule_id != null) continue;
    events.push({
      key: `tx-${tx.id}`,
      date: tx.date,
      name: tx.name,
      amount: Number(tx.amount) || 0,
      is_income: tx.is_income,
      counterparty: tx.counterparty,
      source: "transaction",
      tx_id: tx.id,
    });
  }

  events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.name.localeCompare(b.name);
  });
  return events;
}

/** Attach running balance after each upcoming event. */
export function withProjectedBalances(
  events: UpcomingEvent[],
  startingBalance: number
): UpcomingEvent[] {
  let running = startingBalance;
  return events.map((ev) => {
    if (!ev.is_transfer) {
      running += ev.is_income ? ev.amount : -ev.amount;
    }
    return { ...ev, balance_after: running };
  });
}

export function accountBalances(
  accounts: Account[],
  txs: Transaction[]
): Map<number, number> {
  const map = new Map<number, number>();
  for (const a of accounts) {
    map.set(a.id, Number(a.starting_balance) || 0);
  }
  for (const tx of txs) {
    if (!tx.account_id) continue;
    const cur = map.get(tx.account_id) ?? 0;
    const delta = tx.is_income ? Number(tx.amount) : -Number(tx.amount);
    map.set(tx.account_id, cur + delta);
  }
  return map;
}

/** Approximate monthly cashflow from active recurring rules. */
export function monthlyRuleCashflow(rules: RecurringRule[], today = toISODate()) {
  let income = 0;
  let expense = 0;
  for (const r of rules) {
    if (r.end_date && r.end_date < today) continue;
    const amt = Number(r.amount) || 0;
    let perMonth = 0;
    if (r.interval_unit === "months") perMonth = amt / (r.interval_every || 1);
    else if (r.interval_unit === "weeks")
      perMonth = (amt * 52) / 12 / (r.interval_every || 1);
    else if (r.interval_unit === "days")
      perMonth = (amt * 365) / 12 / (r.interval_every || 1);
    else if (r.interval_unit === "years")
      perMonth = amt / 12 / (r.interval_every || 1);
    if (ruleFlow(r) === "income") income += perMonth;
    else if (ruleFlow(r) === "expense") expense += perMonth;
  }
  return { income, expense, net: income - expense };
}
