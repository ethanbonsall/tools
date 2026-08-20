import { TODOS_CACHE_PREFIX } from "@/lib/appCache";
import { supabase } from "@/lib/supabaseClient";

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

function todosKey(userId: string) {
  return `${TODOS_CACHE_PREFIX}${userId}`;
}

export function readTodosCache(userId: string): TodosSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(todosKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TodosSnapshot;
    if (!parsed || parsed.userId !== userId) return null;
    return {
      ...parsed,
      todos: parsed.todos ?? [],
    };
  } catch {
    return null;
  }
}

export function writeTodosCache(snap: TodosSnapshot) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      todosKey(snap.userId),
      JSON.stringify({ ...snap, updatedAt: Date.now() })
    );
  } catch {
    /* quota / private mode */
  }
}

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

export async function syncTodosFromServer(
  userId: string
): Promise<TodosSnapshot> {
  const snap = await fetchTodosSnapshot(userId);
  writeTodosCache(snap);
  return snap;
}

export function patchTodosCache(userId: string, todos: TodoRow[]) {
  writeTodosCache({
    userId,
    updatedAt: Date.now(),
    todos,
  });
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
