import { useRouter } from "next/router";
import Head from "next/head";
import Link from "next/link";
import { Wallet } from "lucide-react";
import { allocate, monthlyBudget, plannedEvents } from "@/lib/budget";
import { useBudget } from "@/lib/useBudget";
import {
  BudgetPanel,
  BudgetSummary,
  PlanEditor,
  type Edit,
} from "@/components/finance/Budget";
import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CreditCard,
  FileText,
  FileUp,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useToday } from "@/lib/useToday";
import { usePlaidSnapshot } from "@/lib/useBanks";
import { ManualAccount } from "@/components/finance/ManualAccount";
import BankConnections from "@/components/finance/BankConnections";
import { Modal } from "@/components/homebase/Modal";
import { DeleteConfirm } from "@/components/homebase/DeleteConfirm";
import { GuideButton, PageGuide } from "@/components/homebase/PageGuide";
import { FinancesSkeleton } from "@/components/tools/Skeleton";
import { useRequireAuth } from "@/lib/auth";
import { appleStatement } from "@/lib/appleCard";
import {
  addInterval,
  formatMoney,
  listUpcomingEvents,
  withProjectedBalances,
  manualKinds,
  type Account,
  type RecurringRule,
  type Transaction,
  type UpcomingEvent,
} from "@/lib/finance";
import {
  emptyFinanceSnapshot,
  fetchFinanceSnapshot,
  type FinanceSnapshot,
} from "@/lib/financeCache";
import {
  DEFAULT_APPLE_TRUTH_DATE,
  buildCategoryBreakdown,
  buildDailyCashflow,
  buildUnifiedLedger,
  computeAppleCardState,
  dedupeAppleImports,
  findAppleAccount,
  summarizeAccounts,
  type BreakdownSlice,
  type CashflowDay,
  type LedgerEntry,
} from "@/lib/financeView";
import type { BankTransaction } from "@/lib/plaidServer";
import { supabase } from "@/lib/supabaseClient";
import s from "@/styles/finances.module.css";

type TabId = "budget" | "overview" | "statements" | "connections";

type RuleDraft = {
  id: number | null;
  name: string;
  amount: string;
  is_income: boolean;
  every: string;
  unit: RecurringRule["interval_unit"];
  start_date: string;
  end_date: string;
  counterparty: string;
};

const emptyRuleDraft = (today: string): RuleDraft => ({
  id: null,
  name: "",
  amount: "",
  is_income: false,
  every: "1",
  unit: "months",
  start_date: today,
  end_date: "",
  counterparty: "",
});

function CashflowChart({
  series,
  rangeLabel,
}: {
  series: CashflowDay[];
  rangeLabel: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 640;
  const h = 210;
  const padL = 44;
  const padR = 10;
  const padT = 18;
  const padB = 26;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const maxVal = useMemo(() => {
    let m = 100;
    for (const d of series) {
      if (d.income > m) m = d.income;
      if (d.spending > m) m = d.spending;
    }
    return m * 1.1;
  }, [series]);

  const count = Math.max(1, series.length);
  const slotW = innerW / count;
  const barW = Math.max(2, Math.min(10, (slotW - 3) / 2));
  const hovered = hoverIdx !== null ? series[hoverIdx] : null;

  const tickStep = series.length > 45 ? 14 : series.length > 20 ? 6 : 2;

  return (
    <div className={s.chartStage}>
      {hovered && (
        <div className={s.chartTooltip}>
          <span className="font-medium text-ink">{hovered.label}</span>
          <span className="text-emerald-400">
            +{formatMoney(hovered.income)}
          </span>
          <span className="text-ink/90">{formatMoney(-hovered.spending)}</span>
        </div>
      )}
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-52 w-full select-none"
        role="img"
        aria-label={`Income and spending bar chart over ${rangeLabel}`}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {[0, 0.5, 1].map((frac) => {
          const y = padT + innerH * (1 - frac);
          const labelVal = Math.round(maxVal * frac);
          return (
            <g key={frac}>
              <line
                x1={padL}
                x2={w - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={frac === 0 ? 0.18 : 0.08}
                strokeDasharray={frac === 0 ? undefined : "3 3"}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="currentColor"
                opacity="0.5"
              >
                {labelVal >= 1000
                  ? `$${(labelVal / 1000).toFixed(1)}k`
                  : `$${labelVal}`}
              </text>
            </g>
          );
        })}

        {series.map((d, idx) => {
          const xCenter = padL + idx * slotW + slotW / 2;
          const incH = (d.income / maxVal) * innerH;
          const spendH = (Math.max(0, d.spending) / maxVal) * innerH;
          const isHover = hoverIdx === idx;
          return (
            <g
              key={d.date}
              onMouseEnter={() => setHoverIdx(idx)}
              style={{ cursor: "crosshair" }}
            >
              <rect
                x={padL + idx * slotW}
                y={padT}
                width={slotW}
                height={innerH}
                fill={isHover ? "currentColor" : "transparent"}
                fillOpacity={isHover ? 0.05 : 0}
                rx={3}
              />
              {d.income > 0 && (
                <rect
                  x={xCenter - barW - 1}
                  y={padT + innerH - incH}
                  width={barW}
                  height={Math.max(2, incH)}
                  rx={2}
                  fill="#34d399"
                  fillOpacity={isHover ? 1 : 0.85}
                />
              )}
              {d.spending > 0 && (
                <rect
                  x={xCenter + 1}
                  y={padT + innerH - spendH}
                  width={barW}
                  height={Math.max(2, spendH)}
                  rx={2}
                  fill="#f4f4f5"
                  fillOpacity={isHover ? 1 : 0.82}
                />
              )}
              {(idx % tickStep === 0 || idx === series.length - 1) && (
                <text
                  x={xCenter}
                  y={h - 6}
                  textAnchor="middle"
                  fontSize="9.5"
                  fill="currentColor"
                  opacity={isHover ? 0.95 : 0.5}
                >
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function SpendingDonut({
  slices,
  total,
}: {
  slices: BreakdownSlice[];
  total: number;
}) {
  const r = 46;
  const c = 2 * Math.PI * r;

  const segments = slices.reduce<{
    offset: number;
    items: (BreakdownSlice & { dash: number; offset: number })[];
  }>(
    (acc, sl) => {
      const dash = (sl.pct / 100) * c;
      acc.items.push({ ...sl, dash, offset: acc.offset });
      acc.offset += dash;
      return acc;
    },
    { offset: 0, items: [] },
  ).items;

  return (
    <div className={s.donutWrap}>
      <svg
        width="124"
        height="124"
        viewBox="0 0 124 124"
        className="shrink-0 self-center"
        role="img"
        aria-label="Spending category breakdown"
      >
        <circle
          cx="62"
          cy="62"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.08"
          strokeWidth="14"
        />
        {segments.map((seg) => (
          <circle
            key={seg.label}
            cx="62"
            cy="62"
            r={r}
            fill="none"
            stroke={seg.color}
            strokeWidth="14"
            strokeDasharray={`${Math.max(2, seg.dash - 2)} ${c}`}
            strokeDashoffset={-seg.offset}
            transform="rotate(-90 62 62)"
            strokeLinecap="butt"
          />
        ))}
        <text
          x="62"
          y="58"
          textAnchor="middle"
          fontSize="10"
          fill="currentColor"
          opacity="0.55"
        >
          SPENT
        </text>
        <text
          x="62"
          y="74"
          textAnchor="middle"
          fontSize="13.5"
          fontWeight="650"
          fill="currentColor"
        >
          {total >= 1000
            ? `$${(total / 1000).toFixed(1)}k`
            : formatMoney(total)}
        </text>
      </svg>
      <div className={s.legendList}>
        {slices.length === 0 ? (
          <p className="text-xs text-muted">No spending recorded in range.</p>
        ) : (
          slices.map((sl) => (
            <div key={sl.label} className={s.legendRow}>
              <span className={s.legendLabel}>
                <span
                  className={s.legendDot}
                  style={{ backgroundColor: sl.color }}
                />
                <span className={s.legendName}>{sl.label}</span>
              </span>
              <span className="shrink-0 font-medium">
                {formatMoney(sl.total)}{" "}
                <span className="text-muted">({sl.pct}%)</span>
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function FinancesPage() {
  const { userId, loading: authLoading } = useRequireAuth();
  const client = useQueryClient();
  const today = useToday();

  const router = useRouter();
  const store = useBudget(userId);
  const { plan } = store;
  const [edit, setEdit] = useState<Edit | null>(null);
  const [selectedTab, setTab] = useState<TabId>("overview");
  const tab = router.query.oauth_state_id ? "connections" : selectedTab;
  const [manual, setManual] = useState<Account | null>();
  const [rangeDays, setRangeDays] = useState<14 | 30 | 90>(30);

  // Statements & Forecast filters
  const [flowFilter, setFlowFilter] = useState<"all" | "income" | "expense">(
    "all",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [accountFilter, setAccountFilter] = useState("all");
  const [stmtFlowFilter, setStmtFlowFilter] = useState<
    "all" | "spending" | "income"
  >("all");
  const [includePayments, setIncludePayments] = useState(false);

  // Recurring rule modal
  const [ruleDraft, setRuleDraft] = useState<RuleDraft | null>(null);
  const [savingRule, setSavingRule] = useState(false);

  // Apple Card Balance & CSV state
  const [truthBalanceDraft, setTruthBalanceDraft] = useState<string>();
  const [savingTruth, setSavingTruth] = useState(false);
  const [csvPreview, setCsvPreview] = useState<{
    fileName: string;
    parsed: BankTransaction[];
    toInsert: BankTransaction[];
  } | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const [dragOverCsv, setDragOverCsv] = useState(false);
  const [confirmClearApple, setConfirmClearApple] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const plaid = usePlaidSnapshot(userId);
  const finance = useQuery({
    queryKey: ["finance", userId],
    enabled: !!userId,
    queryFn: () => fetchFinanceSnapshot(userId!),
  });

  const { profile, accounts, rules, txs } =
    finance.data ?? emptyFinanceSnapshot("");
  const banks = useMemo(() => plaid.data?.banks ?? [], [plaid.data]);

  const appleAccount = useMemo(() => findAppleAccount(accounts), [accounts]);
  const appleTxs = useMemo(
    () =>
      appleAccount ? txs.filter((t) => t.account_id === appleAccount.id) : [],
    [appleAccount, txs],
  );
  const appleState = useMemo(
    () => computeAppleCardState(appleAccount, profile, appleTxs),
    [appleAccount, appleTxs, profile],
  );

  const balanceInputValue =
    truthBalanceDraft ??
    (appleAccount ? String(Number(appleAccount.starting_balance) || 0) : "");

  const accountSummary = useMemo(
    () => summarizeAccounts(banks, appleState, accounts),
    [appleState, banks, accounts],
  );

  const original = useMemo(
    () => buildUnifiedLedger(banks, appleTxs),
    [appleTxs, banks],
  );

  const ledger = useMemo(() => allocate(original, plan), [original, plan]);
  const cashflow = useMemo(
    () => buildDailyCashflow(ledger, rangeDays, today),
    [ledger, rangeDays, today],
  );

  const breakdown = useMemo(
    () => buildCategoryBreakdown(ledger, rangeDays, today),
    [ledger, rangeDays, today],
  );

  const activeRules = useMemo(
    () => rules.filter((r) => !r.end_date || r.end_date >= today),
    [rules, today],
  );

  const investments =
    accountSummary.invested +
    plan.holdings.reduce((total, h) => total + h.amount, 0);
  const netWorth =
    accountSummary.cashTotal + investments - accountSummary.debtTotal;
  const projected = useMemo(() => {
    const events = [
      ...listUpcomingEvents(rules, txs, today),
      ...plannedEvents(plan, today),
    ].sort((a, b) => a.date.localeCompare(b.date));
    return withProjectedBalances(events, accountSummary.cashTotal);
  }, [rules, txs, plan, today, accountSummary.cashTotal]);
  const budget = useMemo(
    () =>
      monthlyBudget(plan, ledger, projected, today, accountSummary.cashTotal),
    [plan, ledger, projected, today, accountSummary.cashTotal],
  );
  const upcoming = projected.filter(
    (ev) =>
      flowFilter === "all" ||
      (!ev.is_transfer && ev.is_income === (flowFilter === "income")),
  );
  const cutoff = addInterval(today, 30, "days");
  const horizon30Balance =
    projected.filter((ev) => ev.date <= cutoff).at(-1)?.balance_after ??
    accountSummary.cashTotal;
  const complete =
    accountSummary.items.some(
      (a) => a.kind === "bank" && a.currency === "USD" && a.balance !== null,
    ) &&
    !plaid.isError &&
    !finance.isError &&
    !store.query.isError &&
    !banks.some(
      (b) =>
        b.status !== "ok" ||
        b.accounts.some(
          (a) =>
            a.balance === null || a.currency !== "USD" || a.kind === "other",
        ),
    );
  const statements = useMemo(
    () =>
      original.map((row) => {
        const rule = plan.merchants.find(
          (m) => m.name.toLowerCase() === row.name.toLowerCase(),
        );
        const change = plan.edits.find((e) => e.id === row.id);
        return {
          ...row,
          category:
            (change?.category || rule?.category || row.category) +
            (change?.second ? " + " + change.second : "") +
            (change?.exclude ? " · Excluded" : ""),
        };
      }),
    [original, plan],
  );

  const statementAccounts = useMemo(() => {
    const names = new Set<string>();
    for (const item of ledger) names.add(item.account);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [ledger]);

  const filteredStatements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return statements.filter((item) => {
      if (!includePayments && item.isPayment) return false;
      if (accountFilter !== "all" && item.account !== accountFilter)
        return false;
      if (stmtFlowFilter === "spending" && item.isIncome) return false;
      if (stmtFlowFilter === "income" && !item.isIncome) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q) &&
        !item.account.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [accountFilter, includePayments, statements, searchQuery, stmtFlowFilter]);

  const updateCache = useCallback(
    (updater: (prev: FinanceSnapshot) => FinanceSnapshot) => {
      if (!userId) return;
      client.setQueryData<FinanceSnapshot>(["finance", userId], (cur) =>
        cur ? updater(cur) : cur,
      );
      void client.invalidateQueries({ queryKey: ["home", userId] });
    },
    [client, userId],
  );

  const ensureAppleAccount = useCallback(
    async (initialBalance = 0): Promise<Account> => {
      if (appleAccount) return appleAccount;
      const { data, error } = await supabase
        .from("accounts")
        .insert({
          user_id: userId!,
          name: "Apple Card",
          account_type: "debt",
          starting_balance: initialBalance,
        })
        .select("*")
        .single();
      if (error) throw error;
      const created = data as Account;
      updateCache((prev) => ({
        ...prev,
        accounts: [...prev.accounts, created],
      }));
      return created;
    },
    [appleAccount, updateCache, userId],
  );

  async function saveAppleTruth(e: FormEvent) {
    e.preventDefault();
    if (!userId) return;
    const balance = Number(balanceInputValue);
    if (!Number.isFinite(balance)) {
      toast.error("Enter a valid balance.");
      return;
    }
    const nextDate =
      profile?.last_expense_prompt_date || DEFAULT_APPLE_TRUTH_DATE;
    setSavingTruth(true);
    try {
      const target = await ensureAppleAccount(balance);
      const { error: accErr } = await supabase
        .from("accounts")
        .update({ starting_balance: balance })
        .eq("id", target.id);
      if (accErr) throw accErr;

      const { error: profErr } = await supabase
        .from("finance_profiles")
        .upsert({
          user_id: userId,
          last_expense_prompt_date: nextDate,
        });
      if (profErr) throw profErr;

      updateCache((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === target.id ? { ...a, starting_balance: balance } : a,
        ),
        profile: {
          user_id: userId,
          onboarded_at: prev.profile?.onboarded_at ?? null,
          last_expense_prompt_date: nextDate,
        },
      }));
      setTruthBalanceDraft(undefined);
      toast.success("Apple Card balance updated");
    } catch {
      toast.error("Couldn’t save Apple Card balance. Please try again.");
    } finally {
      setSavingTruth(false);
    }
  }

  async function handleCsvFile(file: File) {
    try {
      if (file.size > 2_000_000) throw Error("File too large");
      const text = await file.text();
      const parsed = appleStatement(text);
      const toInsert = dedupeAppleImports(parsed, appleTxs);
      setCsvPreview({ fileName: file.name, parsed, toInsert });
    } catch {
      toast.error("Choose a valid Apple Card CSV statement under 2 MB.");
    }
  }

  async function confirmImportCsv() {
    if (!userId || !csvPreview) return;
    if (csvPreview.toInsert.length === 0) {
      toast.info("All transactions in this CSV are already stored.");
      setCsvPreview(null);
      return;
    }
    setImportingCsv(true);
    try {
      const target = await ensureAppleAccount(Number(balanceInputValue) || 0);
      if (!profile?.last_expense_prompt_date) {
        await supabase.from("finance_profiles").upsert({
          user_id: userId,
          last_expense_prompt_date: DEFAULT_APPLE_TRUTH_DATE,
        });
      }

      const payload = csvPreview.toInsert.map((row) => ({
        user_id: userId,
        name: row.name.slice(0, 180),
        amount: Math.abs(row.amount),
        date: row.date,
        account_id: target.id,
        counterparty: row.kind || null,
        is_income: row.amount < 0,
        category: row.category || "Apple Card",
        detached: true,
      }));

      const inserted: Transaction[] = [];
      for (let i = 0; i < payload.length; i += 200) {
        const chunk = payload.slice(i, i + 200);
        const { data, error } = await supabase
          .from("transactions")
          .insert(chunk)
          .select("*");
        if (error) throw error;
        inserted.push(...((data ?? []) as Transaction[]));
      }

      updateCache((prev) => ({
        ...prev,
        txs: [...inserted, ...prev.txs].sort((a, b) =>
          b.date.localeCompare(a.date),
        ),
        profile: prev.profile ?? {
          user_id: userId,
          onboarded_at: null,
          last_expense_prompt_date: DEFAULT_APPLE_TRUTH_DATE,
        },
      }));
      toast.success(
        `Imported ${inserted.length} Apple Card transaction${inserted.length === 1 ? "" : "s"}`,
      );
      setCsvPreview(null);
    } catch {
      toast.error("Couldn’t import CSV transactions. Please try again.");
    } finally {
      setImportingCsv(false);
    }
  }

  async function deleteAppleTx(txId: number) {
    try {
      const { error } = await supabase
        .from("transactions")
        .delete()
        .eq("id", txId);
      if (error) throw error;
      updateCache((prev) => ({
        ...prev,
        txs: prev.txs.filter((t) => t.id !== txId),
      }));
      toast.success("Transaction removed");
    } catch {
      toast.error("Couldn’t remove transaction.");
    }
  }

  async function clearAppleCsv() {
    if (!appleAccount) return;
    setConfirmClearApple(false);
    try {
      const { error } = await supabase
        .from("transactions")
        .delete()
        .eq("account_id", appleAccount.id);
      if (error) throw error;
      updateCache((prev) => ({
        ...prev,
        txs: prev.txs.filter((t) => t.account_id !== appleAccount.id),
      }));
      toast.success("Apple Card transactions cleared");
    } catch {
      toast.error("Couldn’t clear transactions.");
    }
  }

  async function saveRule(e: FormEvent) {
    e.preventDefault();
    if (!userId || !ruleDraft) return;
    const amount = Number(ruleDraft.amount);
    if (!ruleDraft.name.trim() || !Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a valid name and positive amount.");
      return;
    }
    const every = Math.max(1, Number(ruleDraft.every) || 1);
    setSavingRule(true);
    try {
      const row = {
        user_id: userId,
        name: ruleDraft.name.trim(),
        amount,
        is_income: ruleDraft.is_income,
        category: ruleDraft.is_income ? "income" : "recurring",
        interval_every: every,
        interval_unit: ruleDraft.unit,
        start_date: ruleDraft.start_date || today,
        end_date: ruleDraft.end_date || null,
        counterparty: ruleDraft.counterparty.trim() || null,
        account_id: null,
        to_account_id: null,
      };
      if (ruleDraft.id != null) {
        const { data, error } = await supabase
          .from("recurring_rules")
          .update(row)
          .eq("id", ruleDraft.id)
          .select("*")
          .single();
        if (error) throw error;
        const saved = data as RecurringRule;
        updateCache((prev) => ({
          ...prev,
          rules: prev.rules.map((r) => (r.id === saved.id ? saved : r)),
        }));
      } else {
        const { data, error } = await supabase
          .from("recurring_rules")
          .insert(row)
          .select("*")
          .single();
        if (error) throw error;
        const created = data as RecurringRule;
        updateCache((prev) => ({
          ...prev,
          rules: [...prev.rules, created],
        }));
      }
      setRuleDraft(null);
      toast.success("Recurring schedule saved");
    } catch {
      toast.error("Couldn’t save recurring rule. Please try again.");
    } finally {
      setSavingRule(false);
    }
  }

  async function deleteRule(ruleId: number) {
    try {
      const { error } = await supabase
        .from("recurring_rules")
        .delete()
        .eq("id", ruleId);
      if (error) throw error;
      updateCache((prev) => ({
        ...prev,
        rules: prev.rules.filter((r) => r.id !== ruleId),
      }));
      toast.success("Recurring rule deleted");
    } catch {
      toast.error("Couldn’t delete recurring rule.");
    }
  }

  async function skipOccurrence(ev: UpcomingEvent) {
    if (ev.rule_id == null) return;
    const rule = rules.find((r) => r.id === ev.rule_id);
    if (!rule) return;
    const nextSkips = Array.from(
      new Set([...(rule.skip_dates ?? []), ev.date]),
    );
    try {
      const { error } = await supabase
        .from("recurring_rules")
        .update({ skip_dates: nextSkips })
        .eq("id", rule.id);
      if (error) throw error;
      updateCache((prev) => ({
        ...prev,
        rules: prev.rules.map((r) =>
          r.id === rule.id ? { ...r, skip_dates: nextSkips } : r,
        ),
      }));
    } catch {
      toast.error("Couldn’t skip occurrence.");
    }
  }

  function openEditRule(r: RecurringRule) {
    setRuleDraft({
      id: r.id,
      name: r.name,
      amount: String(r.amount),
      is_income: r.is_income,
      every: String(r.interval_every),
      unit: r.interval_unit,
      start_date: r.start_date || today,
      end_date: r.end_date ?? "",
      counterparty: r.counterparty ?? "",
    });
  }

  const handleOAuthResume = useCallback(() => {
    setTab("connections");
  }, []);

  if (finance.isLoadingError) {
    return (
      <main className={"hb-page " + s.page}>
        <button className="hb-secondary" onClick={() => void finance.refetch()}>
          Retry loading finances
        </button>
      </main>
    );
  }

  if (
    authLoading ||
    finance.isPending ||
    plaid.isPending ||
    store.query.isPending
  ) {
    return <FinancesSkeleton />;
  }

  return (
    <main className={"hb-page " + s.page}>
      <Head>
        <title>Finances · Homebase</title>
      </Head>

      <header className={s.header}>
        <h1>Finances</h1>

        <nav className={s.tabBar} aria-label="Finances sections">
          {(
            [
              { id: "overview", label: "Overview", icon: BarChart3 },
              { id: "budget", label: "Budget", icon: Wallet },
              {
                id: "statements",
                label: "Activity",
                icon: FileText,
              },
              { id: "connections", label: "Accounts", icon: Link2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={s.tabBtn}
              data-active={tab === id}
              onClick={() => setTab(id)}
            >
              {tab === id && (
                <motion.span
                  layoutId="fin-tab"
                  transition={{ type: "spring", stiffness: 500, damping: 38 }}
                  className={s.tabPill}
                />
              )}
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </header>
      <PageGuide
        userId={userId}
        pageId="finances"
        hideTrigger
        title="Finances"
        summary="Track balances, recurring bills, monthly budgets, and spending. Manual accounts work immediately—Plaid bank syncing and Apple Card CSV imports are completely optional."
        steps={[
          "Start in Accounts to add manual checking, savings, credit, or loan balances.",
          "Optionally connect Plaid production keys in Settings for automatic bank sync.",
          "Use Budget and Bills to project upcoming cash flow across the month.",
        ]}
        links={[
          { label: "Home", href: "/app", note: "displays your daily spending chart" },
          { label: "Goals", href: "/goals", note: "tracks savings goals alongside accounts" },
          { label: "Settings", href: "/profile", note: "add optional Plaid credentials" },
        ]}
        setupNote={
          <>
            <strong>Optional bank sync:</strong> Manual accounts work with zero
            keys. To sync banks automatically, add your own production credentials
            from{" "}
            <a
              href="https://dashboard.plaid.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-mint underline-offset-2 hover:underline"
            >
              Plaid Dashboard
            </a>{" "}
            in{" "}
            <Link
              href="/profile"
              className="text-mint underline-offset-2 hover:underline"
            >
              Settings
            </Link>
            .
          </>
        }
      />

      {(plaid.isError ||
        banks.some(
          (b) =>
            b.status !== "ok" ||
            b.accounts.some(
              (a) =>
                a.balance == null || a.currency !== "USD" || a.kind === "other",
            ),
        )) && (
        <p className="mb-4 text-xs text-muted" role="status">
          Totals include supported USD accounts only and may be incomplete.
          Check Accounts for bank status.
        </p>
      )}
      {store.query.isError && (
        <button
          className="hb-secondary"
          onClick={() => void store.query.refetch()}
        >
          Budget unavailable · Retry
        </button>
      )}
      {edit && (
        <PlanEditor
          key={userId}
          store={store}
          b={budget}
          today={today}
          edit={edit}
          close={() => setEdit(null)}
        />
      )}
      {(tab === "overview" || tab === "budget") && store.query.isSuccess && (
        <BudgetSummary
          plan={plan}
          b={budget}
          today={today}
          complete={complete}
          overview={tab === "overview"}
          open={() =>
            tab === "overview" ? setTab("budget") : setEdit({ kind: "plan" })
          }
        />
      )}
      <AnimatePresence mode="wait" initial={false}>
        {tab === "budget" && store.query.isSuccess && (
          <motion.div
            key="budget"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <BudgetPanel
              plan={plan}
              edit={setEdit}
              b={budget}
              invested={accountSummary.invested}
              recurring={(row) =>
                setRuleDraft({
                  ...emptyRuleDraft(today),
                  name: row.name,
                  amount: String(row.amount),
                  start_date: addInterval(row.date, 1, "months"),
                })
              }
            />
          </motion.div>
        )}
        {tab === "overview" && (
          <motion.div
            key="overview"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="space-y-6"
          >
            {/* KPI strip */}
            <section className={s.kpiGrid}>
              <div className={`panel ${s.kpiCard}`}>
                <span className={s.kpiLabel}>Net worth</span>
                <span className={s.kpiValue}>{formatMoney(netWorth)}</span>
                <span className={s.kpiSub}>Tracked assets less debt</span>
              </div>
              <div className={`panel ${s.kpiCard}`}>
                <span className={s.kpiLabel}>Cash & banking</span>
                <span className={s.kpiValue}>
                  {formatMoney(accountSummary.cashTotal)}
                </span>
                <span className={s.kpiSub}>Tracked cash accounts</span>
              </div>
              <div className={`panel ${s.kpiCard}`}>
                <span className={s.kpiLabel}>Cards & debt</span>
                <span className={s.kpiValue}>
                  {formatMoney(accountSummary.debtTotal)}
                </span>
                <span className={s.kpiSub}>Credit & loans</span>
              </div>
              <div className={`panel ${s.kpiCard}`}>
                <span className={s.kpiLabel}>Investments</span>
                <span className={s.kpiValue}>{formatMoney(investments)}</span>
                <span className={s.kpiSub}>Linked and manually tracked</span>
              </div>
            </section>

            {/* Charts */}
            <section className={s.chartsGrid}>
              <div className={`panel ${s.panelCard}`}>
                <div className={s.panelHead}>
                  <div>
                    <h2 className={s.panelTitle}>Income vs. spending</h2>
                    <div className="mt-1 flex items-center gap-4 text-xs text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        Income ({formatMoney(cashflow.totalIncome)})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-ink" />
                        Spending ({formatMoney(cashflow.totalSpending)})
                      </span>
                    </div>
                  </div>
                  <div
                    className={s.rangeGroup}
                    role="group"
                    aria-label="Timeframe"
                  >
                    {([14, 30, 90] as const).map((daysCount) => (
                      <button
                        key={daysCount}
                        type="button"
                        className={s.rangeBtn}
                        data-active={rangeDays === daysCount}
                        onClick={() => setRangeDays(daysCount)}
                      >
                        {daysCount}D
                      </button>
                    ))}
                  </div>
                </div>
                <CashflowChart
                  series={cashflow.series}
                  rangeLabel={`${rangeDays} days`}
                />
              </div>

              <div className={`panel ${s.panelCard}`}>
                <div className={s.panelHead}>
                  <h2 className={s.panelTitle}>Spending breakdown</h2>
                  <span className="text-xs text-muted">Last {rangeDays}d</span>
                </div>
                <SpendingDonut
                  slices={breakdown}
                  total={cashflow.totalSpending}
                />
              </div>
            </section>

            {/* Accounts grid */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className={s.panelTitle}>Account balances</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="hb-secondary"
                    onClick={() => setManual(null)}
                  >
                    <Plus size={15} /> Manual account
                  </button>
                  <button
                    type="button"
                    className="hb-secondary"
                    onClick={() => setTab("connections")}
                  >
                    Manage connections
                  </button>
                </div>
              </div>
              {accountSummary.items.length === 0 ? (
                <div className="panel flex flex-wrap items-center justify-between gap-4 p-6">
                  <div>
                    <h3 className="font-semibold">No accounts connected yet</h3>
                    <p className="mt-1 text-sm text-muted">
                      Add a manual account to get started right away, connect a
                      bank via Plaid, or import an optional Apple Card CSV.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="hb-secondary"
                      onClick={() => setManual(null)}
                    >
                      <Plus size={15} /> Manual account
                    </button>
                    <button
                      type="button"
                      className="hb-primary"
                      onClick={() => setTab("connections")}
                    >
                      Connect accounts
                    </button>
                  </div>
                </div>
              ) : (
                <div className={s.accountsGrid}>
                  {accountSummary.items.map((acc) => (
                    <article key={acc.id} className={`panel ${s.accCard}`}>
                      <div className={s.accTop}>
                        <span className={s.accBadge}>
                          {acc.manual?.manual_kind
                            ? manualKinds[acc.manual.manual_kind]
                            : acc.kind === "bank"
                              ? "Cash"
                              : acc.kind}
                        </span>
                        {acc.manual && (
                          <button
                            className="hb-icon"
                            aria-label={"Edit " + acc.name}
                            disabled={acc.manual.id < 0}
                            onClick={() => setManual(acc.manual)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {acc.mask && (
                          <span className="text-xs text-muted tabular-nums">
                            ••{acc.mask}
                          </span>
                        )}
                      </div>
                      <div>
                        <div className={s.accName}>{acc.name}</div>
                        <div className={s.accInst}>{acc.institution}</div>
                      </div>
                      <div className={s.accBal}>
                        {acc.balance === null ? (
                          "—"
                        ) : (
                          <>
                            {acc.kind === "loan" || acc.kind === "credit" ? (
                              <span className="text-sm font-normal text-muted">
                                Owed{" "}
                              </span>
                            ) : null}
                            {formatMoney(acc.balance)}
                          </>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </motion.div>
        )}

        {tab === "statements" && (
          <motion.div
            key="statements"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="space-y-6"
          >
            {/* Recurring & Upcoming Projections */}
            <section className={`panel ${s.panelCard}`}>
              <div className={s.panelHead}>
                <div>
                  <h2 className={s.panelTitle}>Scheduled cash flow</h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Starting cash ({formatMoney(accountSummary.cashTotal)}) →
                    30-day projected:{" "}
                    <span className="font-medium text-ink">
                      {formatMoney(horizon30Balance)}
                    </span>
                    . Includes planned cash flows only.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(["all", "income", "expense"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={s.filterPill}
                      data-active={flowFilter === f}
                      onClick={() => setFlowFilter(f)}
                    >
                      {f === "all"
                        ? "All"
                        : f === "income"
                          ? "Income"
                          : "Charges"}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="hb-primary"
                    onClick={() => setRuleDraft(emptyRuleDraft(today))}
                  >
                    <Plus size={15} />
                    Add recurring
                  </button>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto pr-1">
                {upcoming.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted">
                    No upcoming scheduled income or charges. Click Add recurring
                    to project future cashflow.
                  </p>
                ) : (
                  <div className={s.ledgerList}>
                    {upcoming.map((ev) => (
                      <div key={ev.key} className={s.ledgerRow}>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium">
                              {ev.name}
                            </span>
                            {ev.counterparty && (
                              <span className={s.sourceChip}>
                                {ev.counterparty}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-muted tabular-nums">
                            {ev.date} · Projected balance after:{" "}
                            <span className="font-medium text-ink/90">
                              {formatMoney(ev.balance_after ?? 0)}
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <span
                            className={`font-semibold tabular-nums ${
                              ev.is_income ? "text-emerald-400" : "text-ink"
                            }`}
                          >
                            {ev.is_income ? "+" : "-"}
                            {formatMoney(ev.amount)}
                          </span>
                          {ev.rule_id != null && (
                            <button
                              type="button"
                              aria-label={`Skip ${ev.name} on ${ev.date}`}
                              className="text-muted transition hover:text-red-400"
                              onClick={() => void skipOccurrence(ev)}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {activeRules.length > 0 && (
                <div className="border-t border-line pt-3">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                    Active recurring schedules ({activeRules.length})
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {activeRules.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line bg-paper/55 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">{r.name}</div>
                          <div className="text-muted">
                            Every {r.interval_every} {r.interval_unit} ·{" "}
                            {r.is_income ? "+" : "-"}
                            {formatMoney(Number(r.amount))}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            aria-label={`Edit ${r.name}`}
                            className="text-muted hover:text-ink"
                            onClick={() => openEditRule(r)}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${r.name}`}
                            className="text-muted hover:text-red-400"
                            onClick={() => void deleteRule(r.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Statements Ledger */}
            <section className={`panel ${s.panelCard}`}>
              <div className={s.panelHead}>
                <h2 className={s.panelTitle}>Statements & transactions</h2>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
                  <input
                    type="checkbox"
                    checked={includePayments}
                    onChange={(e) => setIncludePayments(e.target.checked)}
                  />
                  Show card payments & transfers
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[12rem] flex-1">
                  <Search
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                  />
                  <input
                    type="search"
                    placeholder="Search merchant or category..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-xl border border-line bg-paper/70 py-2 pl-8 pr-3 text-sm"
                  />
                </div>
                <select
                  aria-label="Filter by account"
                  value={accountFilter}
                  onChange={(e) => setAccountFilter(e.target.value)}
                  className="rounded-xl border border-line bg-paper/70 px-3 py-2 text-sm"
                >
                  <option value="all">All accounts</option>
                  {statementAccounts.map((acc) => (
                    <option key={acc} value={acc}>
                      {acc}
                    </option>
                  ))}
                </select>
                {(["all", "spending", "income"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className={s.filterPill}
                    data-active={stmtFlowFilter === kind}
                    onClick={() => setStmtFlowFilter(kind)}
                  >
                    {kind === "all"
                      ? "All"
                      : kind === "spending"
                        ? "Spending"
                        : "Income & Credits"}
                  </button>
                ))}
              </div>

              {filteredStatements.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted">
                  No matching transactions. Connect a bank or import an Apple
                  Card CSV in Accounts.
                </p>
              ) : (
                <div className="max-h-[30rem] overflow-y-auto pr-1">
                  <div className={s.ledgerList}>
                    {filteredStatements.map((item: LedgerEntry) => (
                      <div key={item.id} className={s.ledgerRow}>
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span
                            className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line ${
                              item.isIncome ? "text-emerald-400" : "text-ink/80"
                            }`}
                          >
                            {item.isIncome ? (
                              <ArrowDownRight size={14} />
                            ) : (
                              <ArrowUpRight size={14} />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium">
                                {item.name}
                              </span>
                              {item.pending && (
                                <span className={s.sourceChip}>Pending</span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                              <span className="tabular-nums">{item.date}</span>
                              <span>·</span>
                              <span>{item.account}</span>
                              <span>·</span>
                              <span>{item.category}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`font-semibold tabular-nums ${
                              item.isIncome ? "text-emerald-400" : "text-ink"
                            }`}
                          >
                            {item.isIncome ? "+" : "-"}
                            {formatMoney(item.amount)}
                          </span>
                          {store.query.isSuccess &&
                            !item.isPayment &&
                            !item.pending &&
                            item.currency === "USD" && (
                              <button
                                type="button"
                                title="Edit budget category or split"
                                aria-label={"Budget settings for " + item.name}
                                onClick={() =>
                                  setEdit({
                                    kind: "transaction",
                                    row: original.find(
                                      (r) => r.id === item.id,
                                    )!,
                                  })
                                }
                              >
                                <Pencil size={15} />
                              </button>
                            )}
                          {item.source === "apple" && item.dbId != null && (
                            <button
                              type="button"
                              aria-label={`Delete ${item.name}`}
                              className="text-muted transition hover:text-red-400"
                              onClick={() => void deleteAppleTx(item.dbId!)}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </motion.div>
        )}

        {tab === "connections" && (
          <motion.div
            key="connections"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="space-y-6"
          >
            {userId && (
              <BankConnections
                key={userId}
                owner={userId}
                onOAuthResume={handleOAuthResume}
              />
            )}

            <section className="panel space-y-3 p-5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Manual accounts</h2>
                <button
                  className="hb-secondary"
                  onClick={() => setManual(null)}
                >
                  <Plus size={15} /> Add account
                </button>
              </div>
              <p className="text-muted">
                Track student loans, auto loans, mortgages, credit cards and
                cash from institutions without Plaid. Only add accounts that
                aren’t already linked.
              </p>
              {accounts
                .filter((a) => a.manual_kind)
                .map((a) => (
                  <button
                    key={a.id}
                    disabled={a.id < 0}
                    onClick={() => setManual(a)}
                    className="flex w-full items-center gap-3 border-t border-line pt-3 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{a.name}</div>
                      <span className="text-xs text-muted">
                        {manualKinds[a.manual_kind!]}
                      </span>
                    </div>
                    <span className="tabular-nums">
                      {formatMoney(Number(a.starting_balance))}
                    </span>
                    <Pencil size={15} />
                  </button>
                ))}
            </section>

            {/* Apple Card Balance + CSV */}
            <section className="panel space-y-5 p-5 text-sm tabular-nums">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <CreditCard size={17} />
                    Apple Card
                    <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-muted">
                      Optional
                    </span>
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Only needed if you use Apple Card—skip this if you track
                    other cards manually or via Plaid.
                  </p>
                </div>
                {appleTxs.length > 0 && (
                  <DeleteConfirm
                    label={`Clear ${appleTxs.length} Apple Card transactions`}
                    armed={confirmClearApple}
                    setArmed={setConfirmClearApple}
                    disabled={false}
                    onConfirm={() => void clearAppleCsv()}
                  />
                )}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <form
                  onSubmit={saveAppleTruth}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-paper/55 p-4"
                >
                  <div className="font-semibold">Change balance</div>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      step="0.01"
                      required
                      aria-label="Apple Card balance"
                      placeholder="0.00"
                      value={balanceInputValue}
                      onChange={(e) => setTruthBalanceDraft(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink"
                    />
                    <button
                      type="submit"
                      className="hb-primary"
                      disabled={savingTruth}
                    >
                      {savingTruth ? "Saving…" : "Save"}
                    </button>
                  </div>
                </form>

                <div className="space-y-3 rounded-xl border border-line bg-paper/55 p-4">
                  <div className="font-semibold">Import Apple Card CSV</div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    hidden
                    accept=".csv,text/csv"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void handleCsvFile(file);
                    }}
                  />
                  <div
                    role="button"
                    tabIndex={0}
                    data-drag={dragOverCsv}
                    className={s.dropZone}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverCsv(true);
                    }}
                    onDragLeave={() => setDragOverCsv(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverCsv(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void handleCsvFile(file);
                    }}
                  >
                    <FileUp size={18} className="mx-auto mb-1.5 text-muted" />
                    <div className="text-xs font-medium">
                      Click or drop Apple Wallet CSV
                    </div>
                  </div>

                  {csvPreview && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3 text-xs">
                      <div>
                        <div className="font-medium">{csvPreview.fileName}</div>
                        <div className="text-muted">
                          {csvPreview.toInsert.length} new transaction
                          {csvPreview.toInsert.length === 1 ? "" : "s"}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="hb-secondary"
                          onClick={() => setCsvPreview(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="hb-primary"
                          disabled={importingCsv}
                          onClick={() => void confirmImportCsv()}
                        >
                          {importingCsv
                            ? "Importing…"
                            : csvPreview.toInsert.length > 0
                              ? `Import ${csvPreview.toInsert.length}`
                              : "Done"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
          </motion.div>
        )}
      </AnimatePresence>

      {manual !== undefined && userId && (
        <ManualAccount
          key={userId}
          owner={userId}
          initial={manual}
          close={() => setManual(undefined)}
        />
      )}
      {ruleDraft && (
        <Modal
          title={
            ruleDraft.id != null
              ? "Edit recurring item"
              : "Add recurring charge / income"
          }
          close={() => setRuleDraft(null)}
        >
          <form className="hb-form" onSubmit={saveRule}>
            <div className="hb-choice" role="group" aria-label="Cashflow type">
              <button
                type="button"
                aria-pressed={!ruleDraft.is_income}
                onClick={() => setRuleDraft({ ...ruleDraft, is_income: false })}
              >
                Charge / Expense
              </button>
              <button
                type="button"
                aria-pressed={ruleDraft.is_income}
                onClick={() => setRuleDraft({ ...ruleDraft, is_income: true })}
              >
                Income
              </button>
            </div>
            <label>
              Name
              <input
                data-focus
                required
                maxLength={120}
                placeholder="Rent, Paycheck, iCloud+"
                value={ruleDraft.name}
                onChange={(e) =>
                  setRuleDraft({ ...ruleDraft, name: e.target.value })
                }
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Amount ($)
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0.00"
                  value={ruleDraft.amount}
                  onChange={(e) =>
                    setRuleDraft({ ...ruleDraft, amount: e.target.value })
                  }
                />
              </label>
              <label>
                Counterparty
                <input
                  maxLength={120}
                  placeholder="Optional merchant/employer"
                  value={ruleDraft.counterparty}
                  onChange={(e) =>
                    setRuleDraft({
                      ...ruleDraft,
                      counterparty: e.target.value,
                    })
                  }
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Every
                <input
                  type="number"
                  min={1}
                  required
                  value={ruleDraft.every}
                  onChange={(e) =>
                    setRuleDraft({ ...ruleDraft, every: e.target.value })
                  }
                />
              </label>
              <label>
                Unit
                <select
                  value={ruleDraft.unit}
                  onChange={(e) =>
                    setRuleDraft({
                      ...ruleDraft,
                      unit: e.target.value as RecurringRule["interval_unit"],
                    })
                  }
                >
                  <option value="days">days</option>
                  <option value="weeks">weeks</option>
                  <option value="months">months</option>
                  <option value="years">years</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Starts
                <input
                  type="date"
                  required
                  value={ruleDraft.start_date}
                  onChange={(e) =>
                    setRuleDraft({ ...ruleDraft, start_date: e.target.value })
                  }
                />
              </label>
              <label>
                Ends (optional)
                <input
                  type="date"
                  value={ruleDraft.end_date}
                  onChange={(e) =>
                    setRuleDraft({ ...ruleDraft, end_date: e.target.value })
                  }
                />
              </label>
            </div>
            <button
              type="submit"
              className="hb-primary"
              disabled={savingRule || !ruleDraft.name.trim()}
            >
              {savingRule ? "Saving…" : "Save recurring"}
            </button>
          </form>
        </Modal>
      )}
      <div className="mt-auto flex justify-end pt-4">
        <GuideButton userId={userId} pageId="finances" label="Guide" />
      </div>
    </main>
  );
}
