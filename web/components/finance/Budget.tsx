import { useState, type FormEvent } from "react";
import { ArrowRight, Plus, Pencil, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/homebase/Modal";
import { formatMoney as money } from "@/lib/finance";
import type { LedgerEntry } from "@/lib/financeView";
import {
  withoutCategoryLimit,
  type monthlyBudget,
  type Plan,
  type Pay,
} from "@/lib/budget";
import type { useBudget } from "@/lib/useBudget";
import s from "@/styles/budget.module.css";

type Budget = ReturnType<typeof monthlyBudget>;
type Store = ReturnType<typeof useBudget>;
type Group = "limits" | "income" | "holdings" | "expenses";
export type Edit =
  | { kind: Group | "plan"; index?: number; name?: string; amount?: number }
  | { kind: "transaction"; row: LedgerEntry }
  | { kind: "limits"; name: string; index: number; deleting: true };
const short = (date: string) =>
  new Date(date + "T12:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const labels = {
  income: "Pay schedule",
  limits: "Category limit",
  expenses: "Planned expense",
  holdings: "Investment",
  plan: "Monthly budget",
  transaction: "Budget transaction",
};
const frequencies = {
  weekly: "Weekly",
  biweekly: "Every two weeks",
  twice: "Twice a month",
  monthly: "Monthly",
  once: "One time",
};

export function BudgetSummary({
  plan,
  b,
  today,
  complete,
  open,
  overview,
}: {
  plan: Plan;
  b: Budget;
  today: string;
  complete: boolean;
  open: () => void;
  overview: boolean;
}) {
  const capped = plan.cap > 0;
  const remaining = capped ? plan.cap - b.spent : null;
  const month = new Date(today + "T12:00").toLocaleDateString("en-US", {
    month: "long",
  });
  return (
    <section className={s.summary}>
      <div className={s.primary}>
        <div className={s.line}>
          <h2>
            <Wallet size={17} />
            {month} · Flexible spending
          </h2>
          <button onClick={open}>
            {overview ? "Budget" : capped ? "Edit" : "Set budget"}
            <ArrowRight size={15} />
          </button>
        </div>
        <strong>{complete ? money(b.flexible) : "—"}</strong>
        <p>
          {complete
            ? "Available through " + short(b.through)
            : "Add a cash account or refresh incomplete balances to see an estimate."}
        </p>
        {complete && b.available < 0 && (
          <p className={s.warning}>
            {money(-b.available)} short of bills and your cash buffer.
          </p>
        )}
        <details>
          <summary>How this works</summary>
          <p>
            Current tracked cash less {money(b.due)} in scheduled expenses
            through the next payday or month end, and a {money(plan.reserve)}{" "}
            cash buffer.{" "}
            {capped
              ? "Also capped by your monthly limit less spending and all remaining bills."
              : "No monthly limit set."}{" "}
            Future pay, investments and credit limits are excluded. Add card and
            loan payments to your schedule if cash needs to cover them. Pending
            transactions may change this estimate.
          </p>
        </details>
      </div>
      <div className={s.month}>
        <div className={s.line}>
          <h2>Monthly spending</h2>
          <span>
            {remaining === null ? "No limit" : money(plan.cap) + " limit"}
          </span>
        </div>
        <strong>{money(b.spent)}</strong>
        {capped && (
          <Meter amount={b.spent} limit={plan.cap} reserved={b.reserved} />
        )}
        <p>
          {money(b.reserved)} scheduled
          {b.room !== null && (
            <span className={b.room < 0 ? s.warning : ""}>
              {" "}
              · {money(Math.abs(b.room))}{" "}
              {b.room < 0 ? "over plan" : "left after bills"}
            </span>
          )}
        </p>
        <div className={s.stats}>
          <div>
            <span>Income</span>
            <b>{money(b.income)}</b>
          </div>
          <div>
            <span>Pay remaining</span>
            <b>{money(b.expected)}</b>
          </div>
          <div>
            <span>Savings rate</span>
            <b>{b.savingsRate === null ? "—" : b.savingsRate + "%"}</b>
          </div>
        </div>
      </div>
    </section>
  );
}

function Meter({
  amount,
  limit,
  reserved = 0,
}: {
  amount: number;
  limit: number;
  reserved?: number;
}) {
  const width = (n: number) =>
    Math.max(0, Math.min(100, (n / limit) * 100)) + "%";
  return (
    <div className={s.track} aria-hidden="true">
      <i
        style={{
          width: width(amount),
          background: amount > limit ? "var(--rose)" : undefined,
        }}
      />
      <i style={{ width: width(reserved) }} />
    </div>
  );
}

export function BudgetPanel({
  b,
  plan,
  edit,
  recurring,
  invested,
}: {
  b: Budget;
  plan: Plan;
  edit: (e: Edit) => void;
  recurring: (row: LedgerEntry) => void;
  invested: number;
}) {
  return (
    <div className={s.grid}>
      <section className={s.card}>
        <div className={s.line}>
          <h2>Category budgets</h2>
          <button
            className="hb-secondary"
            onClick={() => edit({ kind: "limits" })}
          >
            <Plus size={15} /> Add limit
          </button>
        </div>
        <p>
          Optional targets within your monthly budget. Suggestions use one third
          of the last 90 days of recorded spending.
        </p>
        {!b.visibleCategories.length && (
          <p>Add a limit now or wait for spending to appear.</p>
        )}
        {b.visibleCategories.map((c) => {
          const index = plan.limits.findIndex(
            (l) => l.name.trim().toLowerCase() === c.name.trim().toLowerCase(),
          );
          const diff = (c.limit ?? 0) - c.spent;
          return (
            <div key={c.name} className={s.categoryRow}>
              <button
                className={s.category}
                onClick={() =>
                  edit({
                    kind: "limits",
                    index,
                    name: c.name,
                    amount: c.suggestion,
                  })
                }
              >
                <div className={s.line}>
                  <b>{c.name}</b>
                  <span>
                    {money(c.spent)}
                    {c.limit !== null ? " / " + money(c.limit) : ""}
                  </span>
                </div>
                {c.limit !== null && <Meter amount={c.spent} limit={c.limit} />}
                <div className={s.line}>
                  <span
                    className={diff < 0 && c.limit !== null ? s.warning : ""}
                  >
                    {c.limit === null
                      ? c.suggestion
                        ? "Suggested " + money(c.suggestion)
                        : "Set a limit"
                      : money(Math.abs(diff)) + (diff < 0 ? " over" : " left")}
                    {c.carry > 0 ? " · " + money(c.carry) + " rolled over" : ""}
                  </span>
                  <span>At this pace {money(c.estimated)}</span>
                </div>
              </button>

              <button
                type="button"
                className={s.deleteLimit}
                aria-label={"Delete " + c.name + " budget"}
                title="Delete category budget"
                onClick={() =>
                  edit({
                    kind: "limits",
                    index,
                    name: c.name,
                    deleting: true,
                  })
                }
              >
                <Trash2 size={16} /> Delete
              </button>
            </div>
          );
        })}
      </section>
      <div className={s.side}>
        <section className={s.card}>
          <h2>Coming up</h2>
          <p>
            {money(b.due)} due through {short(b.through)}. Scheduled income is
            shown separately.
          </p>
          {b.payPeriods.length > 0 && (
            <div className={s.periods}>
              {b.payPeriods.map(({ pay, until, charges }) => (
                <div className={s.line} key={pay.key}>
                  <div>
                    <b>{pay.name}</b>
                    <p>
                      {short(pay.date)} · {money(charges)} due through{" "}
                      {short(until)}
                    </p>
                  </div>
                  <b className={s.positive}>+{money(pay.amount)}</b>
                </div>
              ))}
            </div>
          )}
          {b.next && !b.payPeriods.length && (
            <div className={s.line}>
              <div>
                <b>{b.next.name}</b>
                <p>Next income · {short(b.next.date)}</p>
              </div>
              <b className={s.positive}>+{money(b.next.amount)}</b>
            </div>
          )}
          {!b.next && <p>No upcoming income scheduled.</p>}
          {!b.bills.length && <p>No remaining bills scheduled this month.</p>}
          {b.bills.map((e) => (
            <div className={s.line} key={e.key}>
              <div>
                {e.name}
                <p>{short(e.date)}</p>
              </div>
              <b>{money(e.amount)}</b>
            </div>
          ))}
        </section>
        {(["income", "expenses", "holdings"] as const).map((kind) => (
          <section key={kind} className={s.card}>
            <div className={s.line}>
              <h2>
                {kind === "income"
                  ? "Income plans"
                  : kind === "expenses"
                    ? "Future expenses"
                    : "Investments"}
              </h2>
              <button className="hb-secondary" onClick={() => edit({ kind })}>
                <Plus size={14} />
                Add
              </button>
            </div>
            {kind === "holdings" && (
              <p>
                {money(invested)} linked · Add only holdings outside your
                connected accounts.
              </p>
            )}
            {kind === "income" && !plan.income.length && (
              <p>
                Enter a future start date and take-home pay. Leave blank between
                jobs.
              </p>
            )}
            {kind === "expenses" && !plan.expenses.length && (
              <p>Plan a one-time purchase or upcoming payment.</p>
            )}
            {plan[kind].map((item, i) => (
              <button
                className={s.item}
                key={i}
                onClick={() => edit({ kind, index: i })}
              >
                <div>
                  {"employer" in item ? (
                    <>
                      <b>{item.employer}</b>
                      <p>
                        {item.salary ? money(item.salary) + " annual · " : ""}
                        {item.start ? "Starts " + short(item.start) : ""}
                      </p>
                      <p>
                        {item.first
                          ? frequencies[item.frequency] +
                            " from " +
                            short(item.first)
                          : "No payday yet"}
                      </p>
                    </>
                  ) : (
                    <>
                      <b>{item.name}</b>
                      {"date" in item && <p>{short(item.date)}</p>}
                    </>
                  )}
                </div>
                <span>
                  {"net" in item
                    ? item.net
                      ? money(item.net) + " net"
                      : "—"
                    : money(item.amount)}
                </span>
                <Pencil size={13} />
              </button>
            ))}
          </section>
        ))}
        {!!b.repeat.length && (
          <section className={s.card}>
            <h2>Possible subscriptions</h2>
            <p>
              Similar monthly charges. Review before adding a recurring bill.
            </p>
            {b.repeat.map((r) => (
              <button
                key={r.id}
                className={s.item}
                onClick={() => recurring(r)}
              >
                <b>{r.name}</b>
                <span>{money(r.amount)}</span>
                <Plus size={14} />
              </button>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

export function PlanEditor({
  store,
  b,
  edit,
  today,
  close,
}: {
  store: Store;
  b: Budget;
  edit: Edit;
  today: string;
  close: () => void;
}) {
  const [initial] = useState(() => ({
    plan: store.plan,
    revision: store.query.data?.revision ?? null,
  }));
  const { plan, revision } = initial;
  const [deleting, setDeleting] = useState("deleting" in edit);
  const k = edit.kind;
  const i = "index" in edit ? (edit.index ?? -1) : -1;
  const pay = plan.income[i],
    limit = plan.limits[i];
  const row = edit.kind === "transaction" ? edit.row : undefined;
  const adj = plan.edits.find((e) => e.id === row?.id);
  const merchant = plan.merchants.find(
    (m) => m.name.toLowerCase() === row?.name.toLowerCase(),
  );
  const item =
    k === "expenses"
      ? plan.expenses[i]
      : k === "holdings"
        ? plan.holdings[i]
        : k === "limits"
          ? limit
          : undefined;
  const persist = async (next: Plan) => {
    if (store.saving) return;
    try {
      await store.save({ plan: next, revision });
      close();
    } catch {
      /* useBudget rolls back and reports the error */
    }
  };
  const category =
    edit.kind === "limits" ? (limit?.name ?? edit.name) : undefined;
  if (deleting && category) {
    return (
      <Modal title="Delete category budget?" close={close}>
        <div className="hb-form">
          <p>
            Remove <strong>{category}</strong> from category budgets
            {limit ? " and delete its limit and rollover" : ""}? Your
            transactions and monthly spending total will stay unchanged. You can
            add it back with Add limit.
          </p>
          <footer className="hb-actions">
            <button
              type="button"
              className="hb-secondary"
              data-focus
              disabled={store.saving}
              onClick={close}
            >
              Cancel
            </button>
            <button
              type="button"
              className="hb-secondary"
              style={{ color: "var(--rose)" }}
              disabled={store.saving}
              onClick={() => void persist(withoutCategoryLimit(plan, category))}
            >
              Delete budget
            </button>
          </footer>
        </div>
      </Modal>
    );
  }
  const remove = () => {
    if (k === "limits") {
      setDeleting(true);
      return;
    }
    if (
      k === "transaction" ||
      k === "plan" ||
      !confirm("Remove this item from your plan?")
    )
      return;
    void persist({ ...plan, [k]: plan[k].filter((_, j) => i !== j) });
  };
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const amount = Number(text("amount")),
      name = text("name");
    const next = { ...plan };
    if (k === "plan") {
      next.cap = amount;
      next.reserve = Number(text("reserve"));
    } else if (row) {
      if (!name) return toast.error("Enter a category.");
      const second = text("second"),
        split = Number(text("split"));
      if (!!second !== !!split || split >= row.amount)
        return toast.error(
          "Enter a second category and a smaller split amount.",
        );
      next.edits = [
        ...plan.edits.filter((x) => x.id !== row.id),
        {
          id: row.id,
          category: name,
          second,
          split,
          exclude: !!text("exclude"),
          refund: !!text("refund"),
        },
      ];
      next.merchants = plan.merchants.filter(
        (m) => m.name.toLowerCase() !== row.name.toLowerCase(),
      );
      if (text("remember"))
        next.merchants.push({ name: row.name, category: name });
    } else if (k !== "transaction") {
      if (!name) return toast.error("Enter a name.");
      const entry = { name, amount };
      const start = text("start"),
        first = text("first"),
        net = Number(text("net"));
      if (
        k === "income" &&
        ((!amount && !net) || !!net !== !!first || (first && first < start))
      )
        return toast.error(
          "Enter a salary or a net paycheck with a payday on or after the start date.",
        );
      if (
        k === "limits" &&
        plan.limits.some(
          (l, j) => i !== j && l.name.toLowerCase() === name.toLowerCase(),
        )
      )
        return toast.error("This category already has a limit.");
      const entryValue =
        k === "income"
          ? {
              employer: name,
              salary: amount,
              start,
              first,
              net,
              frequency: text("frequency") as Pay["frequency"],
            }
          : k === "expenses"
            ? { ...entry, date: text("date") }
            : k === "limits"
              ? {
                  ...entry,
                  rollover: !!text("rollover"),
                  since: limit?.rollover
                    ? limit.since
                    : today.slice(0, 8) + "01",
                }
              : entry;
      if (k === "limits")
        next.hiddenCategories = plan.hiddenCategories?.filter(
          (c) => c !== name.toLowerCase(),
        );
      const list = [...plan[k]];
      list[i < 0 ? list.length : i] = entryValue;
      return void persist({ ...next, [k]: list });
    }
    void persist(next);
  }
  const numeric = {
    type: "number",
    step: "0.01",
    min: "0",
    max: "999999999.99",
  };
  return (
    <Modal title={labels[k]} close={close}>
      <form className="hb-form" onSubmit={submit}>
        {row && (
          <p>
            {row.name} · {money(row.amount)}
          </p>
        )}
        {k !== "plan" && (
          <label>
            {k === "income"
              ? "Employer or income source"
              : k === "limits" || row
                ? "Category"
                : "Name"}
            <input
              required
              name="name"
              maxLength={100}
              list={row || k === "limits" ? "budget-categories" : undefined}
              defaultValue={
                row
                  ? (adj?.category ?? merchant?.category ?? row.category)
                  : k === "income"
                    ? pay?.employer
                    : (item?.name ?? ("name" in edit ? edit.name : ""))
              }
            />
          </label>
        )}
        <datalist id="budget-categories">
          {b.categories.map((c) => (
            <option key={c.name} value={c.name} />
          ))}
        </datalist>
        {k !== "transaction" && (
          <label>
            {k === "plan"
              ? "Monthly spending limit ($)"
              : k === "income"
                ? "Gross annual salary ($, optional)"
                : k === "holdings"
                  ? "Current value ($)"
                  : k === "limits"
                    ? "Monthly category limit ($)"
                    : "Amount ($)"}
            <input
              {...numeric}
              name="amount"
              required={k !== "income" && k !== "plan"}
              min={k === "expenses" || k === "limits" ? "0.01" : "0"}
              defaultValue={
                k === "plan"
                  ? plan.cap || ""
                  : k === "income"
                    ? pay?.salary || ""
                    : (item?.amount ??
                      ("amount" in edit ? edit.amount || "" : ""))
              }
              placeholder={k === "plan" ? "No limit" : undefined}
            />
          </label>
        )}
        {k === "plan" && (
          <>
            {b.suggestedCap > 0 && (
              <button
                type="button"
                className="hb-secondary"
                onClick={(e) => {
                  (
                    e.currentTarget.form!.elements.namedItem(
                      "amount",
                    ) as HTMLInputElement
                  ).value = String(b.suggestedCap);
                }}
              >
                Use 90-day suggestion · {money(b.suggestedCap)}
              </button>
            )}
            <label>
              Cash buffer ($)
              <input
                {...numeric}
                name="reserve"
                defaultValue={plan.reserve || ""}
                placeholder="0"
              />
            </label>
            <p className={s.note}>
              Keep this much cash untouched. Your limit includes bills and
              resets each month. Leave it blank to budget using cash alone.
            </p>
          </>
        )}
        {k === "income" && (
          <>
            <label>
              Start date
              <input type="date" name="start" defaultValue={pay?.start} />
            </label>
            <label>
              First payday
              <input type="date" name="first" defaultValue={pay?.first} />
            </label>
            <label>
              Take-home amount per check ($)
              <input {...numeric} name="net" defaultValue={pay?.net || ""} />
            </label>
            <label>
              Frequency
              <select
                name="frequency"
                defaultValue={pay?.frequency ?? "biweekly"}
              >
                {Object.entries(frequencies).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <p className={s.note}>
              Only take-home amounts enter projections. Twice monthly uses the
              15th and month end after the first check. Avoid duplicating income
              already in recurring schedules.
            </p>
          </>
        )}
        {k === "expenses" && (
          <label>
            Planned date
            <input
              name="date"
              required
              type="date"
              min={new Date(Date.parse(today) + 86400000)
                .toISOString()
                .slice(0, 10)}
              defaultValue={plan.expenses[i]?.date}
            />
          </label>
        )}
        {k === "limits" && (
          <label className={s.check}>
            <input
              type="checkbox"
              name="rollover"
              defaultChecked={limit?.rollover}
            />
            Carry unused base limit into the next month only
          </label>
        )}
        {row && (
          <>
            {!row.isIncome && (
              <>
                <label>
                  Split to another category (optional)
                  <input
                    name="second"
                    list="budget-categories"
                    maxLength={100}
                    defaultValue={adj?.second}
                  />
                </label>
                <label>
                  Amount for second category ($)
                  <input
                    {...numeric}
                    name="split"
                    defaultValue={adj?.split || ""}
                  />
                </label>
              </>
            )}
            {row.isIncome && (
              <label className={s.check}>
                <input
                  type="checkbox"
                  name="refund"
                  defaultChecked={
                    adj?.refund ??
                    (row.source === "apple" || /\brefund\b/i.test(row.name))
                  }
                />
                Treat as a refund against spending
              </label>
            )}
            <label className={s.check}>
              <input
                type="checkbox"
                name="remember"
                defaultChecked={!!merchant}
              />
              Use category for this merchant
            </label>
            <label className={s.check}>
              <input
                type="checkbox"
                name="exclude"
                defaultChecked={adj?.exclude}
              />
              Exclude from budget and cash flow
            </label>
          </>
        )}
        <footer className="hb-actions">
          {(i >= 0 || category) && (
            <button
              type="button"
              className="hb-secondary"
              onClick={remove}
              disabled={store.saving}
            >
              {k === "limits" ? "Delete budget" : "Remove"}
            </button>
          )}
          <button type="button" className="hb-secondary" onClick={close}>
            Cancel
          </button>
          <button className="hb-primary" disabled={store.saving}>
            Save changes
          </button>
        </footer>
      </form>
    </Modal>
  );
}
