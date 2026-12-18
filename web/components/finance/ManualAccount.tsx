import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Modal } from "@/components/homebase/Modal";
import { supabase } from "@/lib/supabaseClient";
import {
  accountType,
  adjustedBalance,
  formatMoney,
  manualKinds,
  type ManualKind,
  type Account,
} from "@/lib/finance";
import { nextTempId, type FinanceSnapshot } from "@/lib/financeCache";

type Change = { action: "create" | "update" | "delete"; row: Account };
export function ManualAccount({
  owner,
  initial,
  close,
}: {
  owner: string;
  initial: Account | null;
  close: () => void;
}) {
  const client = useQueryClient();
  const key = ["finance", owner];
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<ManualKind>(
    initial?.manual_kind ?? "student",
  );
  const [mode, setMode] = useState<"set" | "add" | "subtract">("set");
  const [input, setInput] = useState(
    initial ? String(initial.starting_balance) : "",
  );
  const debt = accountType(kind) === "debt";
  const current = Number(initial?.starting_balance ?? 0);
  const save = useMutation({
    gcTime: 0,
    mutationFn: async ({ action, row }: Change) => {
      const { name, starting_balance, account_type, manual_kind } = row;
      const values = { name, starting_balance, account_type, manual_kind };
      const table = supabase.from("accounts");
      const operation =
        action === "create"
          ? table.insert({ ...values, user_id: owner })
          : (action === "delete" ? table.delete() : table.update(values))
              .eq("user_id", owner)
              .eq("id", row.id)
              .eq("manual_kind", initial!.manual_kind!)
              .eq("starting_balance", initial!.starting_balance)
              .eq("name", initial!.name);
      const { data, error } = await operation.select("*").single();
      if (error || !data) throw Error("Couldn’t save this account.");
      return data as Account;
    },
    onMutate: async ({ action, row }) => {
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData<FinanceSnapshot>(
        key,
        (old) =>
          old && {
            ...old,
            accounts:
              action === "create"
                ? [...old.accounts, row]
                : action === "delete"
                  ? old.accounts.filter((a) => a.id !== row.id)
                  : old.accounts.map((a) => (a.id === row.id ? row : a)),
          },
      );
    },
    onSuccess: (saved, { action, row }) => {
      if (action !== "delete")
        client.setQueryData<FinanceSnapshot>(
          key,
          (old) =>
            old && {
              ...old,
              accounts: old.accounts.map((a) => (a.id === row.id ? saved : a)),
            },
        );
      close();
    },
    onError: (_error, { row }) => {
      client.setQueryData<FinanceSnapshot>(key, (old) => {
        if (!old) return old;
        const accounts = old.accounts.filter((a) => a.id !== row.id);
        if (initial) accounts.push(initial);
        return { ...old, accounts: accounts.sort((a, b) => a.id - b.id) };
      });
      toast.error(
        "Couldn’t save this account. Check the latest balance and try again.",
      );
    },
    onSettled: () => client.invalidateQueries({ queryKey: key, exact: true }),
  });
  let balance: number | null = null;
  if (input.trim())
    try {
      balance = adjustedBalance(current, Number(input), mode);
    } catch {
      balance = null;
    }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (balance === null || save.isPending || !name.trim()) return;
    if (name.trim().toLowerCase() === "apple card") {
      toast.error("Use the Apple Card section for this account.");
      return;
    }
    save.mutate({
      action: initial ? "update" : "create",
      row: {
        user_id: owner,
        id: initial?.id ?? nextTempId(),
        created_at: initial?.created_at ?? new Date().toISOString(),
        name: name.trim(),
        manual_kind: kind,
        account_type: accountType(kind),
        starting_balance: balance,
      },
    });
  }
  return (
    <Modal
      title={initial ? "Update manual account" : "Add manual account"}
      close={() => {
        if (!save.isPending) close();
      }}
    >
      <form className="hb-form" onSubmit={submit}>
        <label>
          Account name
          <input
            required
            data-focus
            maxLength={100}
            placeholder="e.g. Federal student loan"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Account type
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as ManualKind)}
          >
            {Object.entries(manualKinds).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {initial && (
          <div className="hb-choice" role="group" aria-label="Update balance">
            {(["set", "subtract", "add"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => {
                  if (mode !== m) {
                    setInput(m === "set" ? String(current) : "");
                    setMode(m);
                  }
                }}
              >
                {m === "set" ? "Set balance" : m === "add" ? "Add" : "Subtract"}
              </button>
            ))}
          </div>
        )}
        <label>
          {mode === "set"
            ? debt
              ? "Amount owed (USD)"
              : "Balance (USD)"
            : "Balance adjustment (USD)"}
          <input
            required
            type="number"
            inputMode="decimal"
            step="0.01"
            min={mode === "set" ? undefined : 0.01}
            value={input}
            placeholder="0.00"
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        {balance !== null && (
          <div className="text-sm tabular-nums">
            {debt ? "Owed" : "Balance"} ·{" "}
            {initial ? formatMoney(current) + " → " : ""}
            {formatMoney(balance)}
          </div>
        )}
        <p className="text-xs text-muted">
          Balance only. Update this when your statement changes. For loans,
          subtract only the principal paid. This won’t record spending or move
          money.
        </p>
        <div className="flex items-center justify-between gap-2">
          {initial ? (
            <button
              type="button"
              className="text-sm text-red-500"
              disabled={save.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    "Remove " + initial.name + " from your manual balances?",
                  )
                )
                  save.mutate({ action: "delete", row: initial });
              }}
            >
              Remove
            </button>
          ) : (
            <button
              type="button"
              className="hb-secondary"
              disabled={save.isPending}
              onClick={close}
            >
              Cancel
            </button>
          )}
          <button
            className="hb-primary"
            disabled={save.isPending || balance === null || !name.trim()}
          >
            {save.isPending
              ? "Saving…"
              : initial
                ? "Save balance"
                : "Add account"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
