import { supabase } from "@/lib/supabaseClient";
import type {
  Account,
  FinanceProfile,
  RecurringRule,
  Transaction,
} from "@/lib/finance";
import { materializeRecurring, toISODate } from "@/lib/finance";

export type FinanceSnapshot = {
  userId: string;
  updatedAt: number;
  profile: FinanceProfile | null;
  accounts: Account[];
  rules: RecurringRule[];
  txs: Transaction[];
  /** YYYY-MM-DD when materialize last ran successfully for this cache. */
  materializedDay?: string | null;
};

export function emptyFinanceSnapshot(userId: string): FinanceSnapshot {
  return {
    userId,
    updatedAt: 0,
    profile: null,
    accounts: [],
    rules: [],
    txs: [],
    materializedDay: null,
  };
}

/** Fetch finance tables from Supabase (no materialize/migrate). */
export async function fetchFinanceSnapshot(
  userId: string
): Promise<FinanceSnapshot> {
  const [p, a, r, t] = await Promise.all([
    supabase
      .from("finance_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.from("accounts").select("*").eq("user_id", userId).order("id"),
    supabase
      .from("recurring_rules")
      .select("*")
      .eq("user_id", userId)
      .order("id"),
    supabase
      .from("transactions")
      .select("*")
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .limit(200),
  ]);

  if (p.error) throw p.error;
  if (a.error) throw a.error;
  if (r.error) throw r.error;
  if (t.error) throw t.error;

  return {
    userId,
    updatedAt: Date.now(),
    profile: (p.data as FinanceProfile) ?? null,
    accounts: (a.data ?? []) as Account[],
    rules: (r.data ?? []) as RecurringRule[],
    txs: ((t.data ?? []) as Transaction[]).map((row) => ({
      ...row,
      detached: Boolean(row.detached),
    })),
  };
}

export async function syncFinanceFromServer(userId: string) {
  await materializeRecurring(userId, toISODate());
  return fetchFinanceSnapshot(userId);
}

let tempIdSeq = -1;
export function nextTempId() {
  tempIdSeq -= 1;
  return tempIdSeq;
}
