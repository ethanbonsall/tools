import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabaseClient";
import { notifySync } from "@/lib/sync";

export type TodoRow = {
  id: number;
  created_at: string;
  task_date: string | null;
  priority: number;
  due_date: string | null;
  title: string;
  content: string | null;
  user_id: string;
  completed: boolean;
};

export type TodosSnapshot = {
  userId: string;
  updatedAt: number;
  todos: TodoRow[];
};

const TODO_SELECT =
  "id,created_at,task_date,priority,due_date,title,content,user_id,completed";

export function emptyTodosSnapshot(userId: string): TodosSnapshot {
  return { userId, updatedAt: 0, todos: [] };
}

export async function fetchTodosSnapshot(
  userId: string
): Promise<TodosSnapshot> {
  const { data, error } = await supabase
    .from("todos")
    .select(TODO_SELECT)
    .eq("user_id", userId)
    .order("task_date", { ascending: true })
    .order("priority", { ascending: true });

  if (error) throw error;

  return {
    userId,
    updatedAt: Date.now(),
    todos: (data ?? []) as TodoRow[],
  };
}

/** Split cached todos into dated week slice + undated backlog. */
export function splitTodosForWeek(
  todos: TodoRow[],
  rangeStartISO: string,
  rangeEndISOExclusive: string
): { week: TodoRow[]; backlog: TodoRow[] } {
  const week: TodoRow[] = [];
  const backlog: TodoRow[] = [];
  for (const t of todos) {
    if (t.task_date == null) {
      backlog.push(t);
      continue;
    }
    if (t.task_date >= rangeStartISO && t.task_date < rangeEndISOExclusive) {
      week.push(t);
    }
  }
  return { week, backlog };
}

export function useTasks(userId: string | null) {
  const client = useQueryClient();
  const key = ["todos", userId];
  const query = useQuery({
    queryKey: key, enabled: !!userId,
    queryFn: () => fetchTodosSnapshot(userId!),
  });
  const save = useMutation({
    mutationKey: key, scope: { id: "tasks" },
    mutationFn: async (change: TaskChange) => {
      const { error } = await change.commit();
      if (error) throw error;
    },
    onMutate: async ({ apply }) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<TodosSnapshot>(key);
      if (before) client.setQueryData(key, { ...before, todos: apply(before.todos) });
      return before;
    },
    onError: (_error, _change, before) => {
      if (before) client.setQueryData(key, before);
      toast.error("Couldn’t save changes. Please try again.");
    },
    onSettled: (_data, error) => {
      if (client.isMutating({ mutationKey: key }) === 1) {
        void client.invalidateQueries({ queryKey: key });
        if (!error) notifySync(userId, "todos");
      }
    },
  });
  function toggle(task: Pick<TodoRow, "id" | "completed">) {
    save.mutate({
      apply: rows => rows.map(t => t.id === task.id ? { ...t, completed: !task.completed } : t),
      commit: () => supabase.from("todos").update({ completed: !task.completed })
        .eq("id", task.id).select("id").single(),
    });
  }
  return { query, save, toggle };
}

type TaskChange = {
  apply: (rows: TodoRow[]) => TodoRow[];
  commit: () => PromiseLike<{ error: unknown }>;
};
