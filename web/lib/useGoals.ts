import {
  useMutation,
  useMutationState,
  useQueries,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { useOptionalAuth } from "./auth";
import { supabase } from "./supabaseClient";
import { notifySync } from "./sync";
import {
  categories,
  normalizeGoal,
  appendLog,
  type Category,
  type Goal,
  type GoalRow,
  type Log,
} from "./goals";

const goalKey = (owner: string | null, category: Category) =>
  ["goals", owner, "tracking", category] as const;

async function fetchGoals(owner: string, category: Category) {
  const { data, error } = await supabase
    .from("goals")
    .select("*")
    .eq("user_id", owner)
    .eq("category", category)
    .order("id", { ascending: false });
  if (error) throw error;
  const goals = (data as GoalRow[]).map(normalizeGoal);
  const byId = new Map(goals.map((g) => [g.id, g]));
  // Page the append-only history separately to avoid truncating totals at
  // the PostgREST response limit. Keep ID lists bounded as well.
  for (let start = 0; start < goals.length; start += 80) {
    const ids = goals.slice(start, start + 80).map((g) => g.id);
    let cursor = 0;
    for (;;) {
      const result = await supabase
        .from("goal_progress")
        .select("*")
        .eq("user_id", owner)
        .in("goal_id", ids)
        .gt("id", cursor)
        .order("id")
        .limit(500);
      if (result.error) throw result.error;
      for (const row of result.data)
        byId.get(row.goal_id)?.logs.push(row as Log);
      if (result.data.length < 500) break;
      cursor = result.data[result.data.length - 1].id;
    }
  }
  return goals;
}

type Change =
  | { kind: "save" | "delete"; goal: Goal }
  | { kind: "log"; log: Log };
function apply(goals: Goal[], change: Change): Goal[] {
  if (change.kind === "log")
    return goals.map((g) =>
      g.id === change.log.goal_id ? appendLog(g, change.log) : g,
    );
  const g = change.goal;
  const rest = goals.filter((item) => item.id !== g.id);
  if (change.kind === "delete") return rest;
  const previous = goals.find((item) => item.id === g.id);
  return [previous ? { ...g, logs: previous.logs } : g, ...rest];
}

export function useGoals(enabled = true) {
  const { userId } = useOptionalAuth();
  const client = useQueryClient();
  const mutationKey = ["goals", userId, "change"];
  const queries = useQueries({
    queries: categories.map((category) => ({
      queryKey: goalKey(userId, category),
      enabled: enabled && !!userId,
      queryFn: () => fetchGoals(userId!, category),
    })),
  });
  const pending = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: (m) => m.state.variables as Change,
  });
  const items = pending
    .reduce(
      apply,
      queries.flatMap((q) => q.data ?? []),
    )
    .sort((a, b) => (a.id < 0 || b.id < 0 ? a.id - b.id : b.id - a.id));
  const save = useMutation({
    mutationKey,
    scope: { id: "goals:" + userId },
    mutationFn: async (change: Change): Promise<Change> => {
      if (!userId) throw Error("Signed out");
      await client.cancelQueries({
        queryKey: ["goals", userId],
        predicate: (query) => query.state.data !== undefined,
      });
      if (change.kind === "log") {
        const { error } = await supabase
          .from("goal_progress")
          .insert({ ...change.log, user_id: userId })
          .select("id")
          .single();
        if (error) throw error;
        return change;
      }
      const {
        id,
        goal_title,
        category,
        description,
        frequency,
        tracking,
        target_amount,
        unit,
        series,
      } = change.goal;
      const fields = {
        goal_title,
        category,
        description,
        frequency,
        tracking,
        target_amount,
        unit,
        series,
      };
      const table = supabase.from("goals");
      const request =
        change.kind === "delete"
          ? table.delete().eq("id", id).eq("user_id", userId)
          : id > 0
            ? table.update(fields).eq("id", id).eq("user_id", userId)
            : table.insert({
                ...fields,
                user_id: userId,
                hit: false,
                year: new Date().getFullYear(),
              });
      const { data, error } = await request.select("id").single();
      if (error) throw error;
      return { ...change, goal: { ...change.goal, id: data.id } };
    },
    onSuccess: (change) => {
      const rows = categories.flatMap(
        (c) => client.getQueryData<Goal[]>(goalKey(userId, c)) ?? [],
      );
      const updated = apply(rows, change);
      for (const category of categories)
        client.setQueryData<Goal[]>(
          goalKey(userId, category),
          (old) => old && updated.filter((g) => g.category === category),
        );
      notifySync(userId, "goals");
    },
    onError: () => toast.error("Couldn’t save goal changes. Please try again."),
    onSettled: () => {
      if (client.isMutating({ mutationKey }) === 1)
        void client.invalidateQueries({ queryKey: ["goals", userId] });
    },
  });
  return {
    items,
    save,
    query: {
      isLoading: queries.some((q) => q.isLoading),
      isPending: !items.length && queries.some((q) => q.isPending),
      isLoadingError: queries.some((q) => q.isLoadingError),
      refetch: () => queries.forEach((q) => void q.refetch()),
    },
  };
}
