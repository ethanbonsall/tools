import type { Account, FinanceProfile, Transaction } from "./finance";
import type { BankTransaction, BankView } from "./plaidServer";

function todayISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysISO(dateStr: string, offset: number): string {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

export const DEFAULT_APPLE_TRUTH_DATE = "2026-12-17";

export type AppleCardState = {
  configured: boolean;
  truthDate: string;
  truthBalance: number;
  postTruthDelta: number;
  postTruthCount: number;
  currentBalance: number;
};

export type DisplayAccount = {
  id: string;
  name: string;
  institution: string;
  mask: string | null;
  kind: "bank" | "credit" | "loan" | "investment" | "other";
  balance: number | null;
  currency: string;
  status: BankView["status"];
  isAppleCard?: boolean;
  manual?: Account;
};

export type LedgerEntry = {
  id: string;
  dbId?: number;
  date: string;
  name: string;
  account: string;
  source: "plaid" | "apple";
  /** Positive = inflow/credit/income; negative = charge/spending/outflow. */
  signedFlow: number;
  amount: number;
  isIncome: boolean;
  isPayment: boolean;
  category: string;
  pending: boolean;
  currency: string;
};

export type CashflowDay = {
  date: string;
  label: string;
  income: number;
  spending: number;
  net: number;
};

export type BreakdownSlice = {
  label: string;
  total: number;
  pct: number;
  color: string;
};

const SLICE_COLORS = [
  "#f4f4f5",
  "#38bdf8",
  "#34d399",
  "#fbbf24",
  "#fb7185",
  "#a78bfa",
];

export function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function findAppleAccount(accounts: readonly Account[]): Account | null {
  return (
    accounts.find((a) => a.name.trim().toLowerCase() === "apple card") ?? null
  );
}

/**
 * Compute live Apple Card balance from the Date of Truth balance plus every
 * transaction strictly after `truthDate` (`tx.date > truthDate`):
 * - Charges (`!tx.is_income`) add to the balance owed.
 * - Payments / credits / refunds (`tx.is_income`) subtract from the balance owed.
 */
export function computeAppleCardState(
  appleAccount: Account | null,
  profile: FinanceProfile | null,
  appleTxs: readonly Transaction[],
): AppleCardState {
  const truthDate =
    profile?.last_expense_prompt_date || DEFAULT_APPLE_TRUTH_DATE;
  const truthBalance = appleAccount
    ? Number(appleAccount.starting_balance) || 0
    : 0;

  let postTruthDelta = 0;
  let postTruthCount = 0;
  for (const tx of appleTxs) {
    if (tx.date > truthDate) {
      const mag = Math.abs(Number(tx.amount) || 0);
      postTruthDelta += tx.is_income ? -mag : mag;
      postTruthCount += 1;
    }
  }

  postTruthDelta = roundMoney(postTruthDelta);
  const currentBalance = roundMoney(truthBalance + postTruthDelta);

  return {
    configured: Boolean(appleAccount) || appleTxs.length > 0,
    truthDate,
    truthBalance,
    postTruthDelta,
    postTruthCount,
    currentBalance,
  };
}

function rowSignature(
  date: string,
  name: string,
  amountCents: number,
  isIncome: boolean,
): string {
  return `${date}|${name.trim().toLowerCase()}|${amountCents}|${isIncome ? 1 : 0}`;
}

/**
 * Filter incoming Apple Wallet CSV transactions against already-stored rows using
 * occurrence counts per signature so overlapping exports never create duplicates
 * while identical same-day purchases (two $4.50 coffees) are preserved.
 */
export function dedupeAppleImports(
  incoming: readonly BankTransaction[],
  existing: readonly Transaction[],
): BankTransaction[] {
  const existingCounts = new Map<string, number>();
  for (const row of existing) {
    const cents = Math.round(Math.abs(Number(row.amount) || 0) * 100);
    const sig = rowSignature(row.date, row.name, cents, Boolean(row.is_income));
    existingCounts.set(sig, (existingCounts.get(sig) ?? 0) + 1);
  }

  const seenInUpload = new Map<string, number>();
  const toInsert: BankTransaction[] = [];
  for (const tx of incoming) {
    const cents = Math.round(Math.abs(Number(tx.amount) || 0) * 100);
    const isIncome = tx.amount < 0;
    const sig = rowSignature(tx.date, tx.name, cents, isIncome);
    const nextIdx = (seenInUpload.get(sig) ?? 0) + 1;
    seenInUpload.set(sig, nextIdx);
    if (nextIdx > (existingCounts.get(sig) ?? 0)) {
      toInsert.push(tx);
    }
  }
  return toInsert;
}

export function summarizeAccounts(
  banks: readonly BankView[],
  appleState: AppleCardState,
  accounts: readonly Account[] = [],
): {
  items: DisplayAccount[];
  cashTotal: number;
  invested: number;
  debtTotal: number;
  netBalance: number;
} {
  const items: DisplayAccount[] = [];
  let cashTotal = 0;
  let invested = 0;
  let debtTotal = 0;

  for (const bank of banks) {
    for (let i = 0; i < bank.accounts.length; i += 1) {
      const acc = bank.accounts[i];
      const kind: DisplayAccount["kind"] =
        acc.kind === "credit"
          ? "credit"
          : acc.kind === "loan"
            ? "loan"
            : acc.kind === "investment" || acc.kind === "brokerage"
              ? "investment"
              : acc.kind === "depository"
                ? "bank"
                : "other";
      if (acc.balance != null && acc.currency === "USD") {
        if (kind === "bank") cashTotal += acc.balance;
        else if (kind === "investment") invested += acc.balance;
        else if (kind !== "other") debtTotal += acc.balance;
      }
      items.push({
        id: `${bank.id}-${i}-${acc.name}`,
        name: acc.name,
        institution: bank.name,
        mask: acc.mask,
        kind,
        balance: acc.balance,
        currency: acc.currency || "USD",
        status: bank.status,
      });
    }
  }

  for (const account of accounts) {
    if (!account.manual_kind) continue;
    const balance = Number(account.starting_balance);
    const kind =
      account.account_type === "bank"
        ? "bank"
        : account.manual_kind === "card"
          ? "credit"
          : "loan";
    if (kind === "bank") cashTotal += balance;
    else debtTotal += balance;
    items.push({
      id: "manual-" + account.id,
      name: account.name,
      institution: "Manual",
      mask: null,
      kind,
      balance,
      currency: "USD",
      status: "ok",
      manual: account,
    });
  }

  if (appleState.configured) {
    debtTotal += appleState.currentBalance;
    items.push({
      id: "apple-card",
      name: "Apple Card",
      institution: "Apple Wallet",
      mask: null,
      kind: "credit",
      balance: appleState.currentBalance,
      currency: "USD",
      status: "ok",
      isAppleCard: true,
    });
  }

  cashTotal = roundMoney(cashTotal);
  debtTotal = roundMoney(debtTotal);
  return {
    items,
    cashTotal,
    debtTotal,
    invested: roundMoney(invested),
    netBalance: roundMoney(cashTotal + invested - debtTotal),
  };
}

function looksLikeCardPaymentOrTransfer(
  name: string,
  category: string,
): boolean {
  const hay = `${name} ${category}`.toLowerCase();
  return (
    category.trim().toLowerCase() === "payment" ||
    hay.includes("apple card payment") ||
    hay.includes("payment - thank you") ||
    hay.includes("credit card payment") ||
    hay.includes("autopay payment") ||
    hay.includes("internal transfer")
  );
}

export function buildUnifiedLedger(
  banks: readonly BankView[],
  appleTxs: readonly Transaction[],
): LedgerEntry[] {
  const out: LedgerEntry[] = [];

  for (const bank of banks) {
    bank.transactions.forEach((t, idx) => {
      const mag = roundMoney(Math.abs(t.amount));
      const isIncome = t.amount < 0;
      const category = t.category || (isIncome ? "Inflow" : "General");
      out.push({
        id: t.ledgerKey ?? `plaid-${bank.id}-${t.date}-${idx}-${t.name}`,
        date: t.date,
        name: t.name,
        account: t.account || bank.name,
        source: "plaid",
        signedFlow: roundMoney(-t.amount),
        amount: mag,
        isIncome,
        isPayment:
          t.excluded || looksLikeCardPaymentOrTransfer(t.name, category),
        category,
        pending: t.pending,
        currency: t.currency || "USD",
      });
    });
  }

  for (const tx of appleTxs) {
    const mag = roundMoney(Math.abs(Number(tx.amount) || 0));
    const isIncome = Boolean(tx.is_income);
    const category =
      tx.category?.trim() || (isIncome ? "Payment / Credit" : "Apple Card");
    const kind = tx.counterparty?.trim() || "";
    const isPayment =
      kind.toLowerCase() === "payment" ||
      looksLikeCardPaymentOrTransfer(tx.name, category);
    out.push({
      id: `apple-${tx.id}`,
      dbId: tx.id,
      date: tx.date,
      name: tx.name,
      account: "Apple Card",
      source: "apple",
      signedFlow: isIncome ? mag : -mag,
      amount: mag,
      isIncome,
      isPayment,
      category,
      pending: false,
      currency: "USD",
    });
  }

  out.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.name.localeCompare(b.name);
  });
  return out;
}

export function buildDailyCashflow(
  ledger: readonly LedgerEntry[],
  daysBack = 30,
  today = todayISO(),
): {
  series: CashflowDay[];
  totalIncome: number;
  totalSpending: number;
  netCashflow: number;
} {
  const startDay = addDaysISO(today, -(daysBack - 1));
  const buckets = new Map<string, { income: number; spending: number }>();

  for (let i = 0; i < daysBack; i += 1) {
    const d = addDaysISO(startDay, i);
    buckets.set(d, { income: 0, spending: 0 });
  }

  for (const item of ledger) {
    if (item.isPayment || item.pending || item.currency !== "USD") continue;
    if (item.date < startDay || item.date > today) continue;
    const b = buckets.get(item.date);
    if (!b) continue;
    if (item.isIncome) b.income += item.amount;
    else b.spending += item.amount;
  }

  let totalIncome = 0;
  let totalSpending = 0;
  const series: CashflowDay[] = [];

  for (const [date, vals] of buckets.entries()) {
    const income = roundMoney(vals.income);
    const spending = roundMoney(vals.spending);
    totalIncome += income;
    totalSpending += spending;
    const dt = new Date(date + "T12:00:00");
    const label = dt.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    series.push({
      date,
      label,
      income,
      spending,
      net: roundMoney(income - spending),
    });
  }

  totalIncome = roundMoney(totalIncome);
  totalSpending = roundMoney(totalSpending);
  return {
    series,
    totalIncome,
    totalSpending,
    netCashflow: roundMoney(totalIncome - totalSpending),
  };
}

export function buildCategoryBreakdown(
  ledger: readonly LedgerEntry[],
  daysBack = 30,
  today = todayISO(),
): BreakdownSlice[] {
  const startDay = addDaysISO(today, -(daysBack - 1));
  const totals = new Map<string, number>();

  for (const item of ledger) {
    if (
      item.isIncome ||
      item.isPayment ||
      item.pending ||
      item.currency !== "USD"
    )
      continue;
    if (item.date < startDay || item.date > today) continue;
    const bucket =
      item.category &&
      item.category !== "General" &&
      item.category !== "Apple Card"
        ? item.category
        : item.name;
    totals.set(bucket, (totals.get(bucket) ?? 0) + item.amount);
  }

  const sorted = [...totals.entries()]
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1]);
  const grandTotal = sorted.reduce((acc, [, v]) => acc + v, 0);
  if (grandTotal <= 0) return [];

  const top = sorted.slice(0, 5);
  const rest = sorted.slice(5).reduce((acc, [, v]) => acc + v, 0);
  if (rest > 0) top.push(["Other", rest]);

  return top.map(([label, total], idx) => ({
    label,
    total: roundMoney(total),
    pct: Math.round((total / grandTotal) * 100),
    color: SLICE_COLORS[idx % SLICE_COLORS.length],
  }));
}
