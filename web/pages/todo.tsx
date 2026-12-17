import React, { useMemo, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  pointerWithin,
  useDroppable,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  rectSortingStrategy,
  arrayMove,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Head from "next/head";
import {
  CalendarDays,
  Inbox,
  CalendarClock,
  Flag,
  Check,
  Minus,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  ListChecks,
} from "lucide-react";
import { Modal } from "@/components/homebase/Modal";
import { TodoSkeleton } from "@/components/tools/Skeleton";
import { useAppearance } from "@/context/themecontext";
import { useRequireAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabaseClient";
import { type TodoRow, useTasks, splitTodosForWeek } from "@/lib/todoCache";

const BACKLOG_ID = "day:backlog";

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function toISODate(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function fromISODate(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function startOfWeekSunday(d: Date) {
  const dt = new Date(d);
  const day = dt.getDay();
  dt.setDate(dt.getDate() - day);
  dt.setHours(0, 0, 0, 0);
  return dt;
}

function addDays(d: Date, days: number) {
  const dt = new Date(d);
  dt.setDate(dt.getDate() + days);
  return dt;
}

function clampYear2100(d: Date) {
  const min = new Date(1900, 0, 1);
  const max = new Date(2100, 11, 31);
  if (d < min) return min;
  if (d > max) return max;
  return d;
}

function prettyDow(d: Date) {
  return d.toLocaleDateString(undefined, { weekday: "short" });
}

function prettyMD(d: Date) {
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function sortByPriority(items: TodoRow[]) {
  return [...items].sort((a, b) => a.priority - b.priority);
}

function withReprioritized(items: TodoRow[]) {
  return items.map((t, i) => ({ ...t, priority: i + 1 }));
}

function dayIdFromISO(iso: string) {
  return `day:${iso}`;
}

function isDayId(id: string) {
  return id.startsWith("day:");
}

function isoFromDayId(dayId: string) {
  return dayId.replace("day:", "");
}

function DroppableDayBody({
  id,
  children,
  className,
  onClick,
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      onClick={onClick}
      className={[className, isOver ? "bg-mint/10" : ""]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
}

type DraftTodo = {
  title: string;
  content: string;
  due_date: string;
  undated: boolean;
};

function SortableTodoCard({
  todo,
  onEdit,
  onDelete,
  onComplete,
  onClearDate,
}: {
  todo: TodoRow;
  onEdit: (t: TodoRow) => void;
  onDelete: (t: TodoRow) => void;
  onComplete: (t: TodoRow) => void;
  onClearDate?: (t: TodoRow) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `todo:${todo.id}` });
  const [deleteHover, setDeleteHover] = useState(false);

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={[
        "task-row relative z-10 transition-colors",
        "cursor-grab active:cursor-grabbing",
        deleteHover ? "bg-red-400/10" : "hover:bg-mint/5",
        isDragging ? "opacity-50" : "",
      ].join(" ")}
      onClick={(e) => {
        e.stopPropagation();
        onEdit(todo);
      }}
      {...attributes}
      {...listeners}
    >
      <div className="relative z-20 flex w-full flex-row justify-between gap-1">
        <button
          className={[
            "flex h-6 w-6 items-center justify-center rounded-md text-base leading-none transition",
            deleteHover
              ? "bg-red-100 text-red-600"
              : "text-muted hover:bg-red-100 hover:text-red-600",
          ].join(" ")}
          onMouseEnter={() => setDeleteHover(true)}
          onMouseLeave={() => setDeleteHover(false)}
          onClick={(e) => {
            e.stopPropagation();
            onDelete(todo);
          }}
          type="button"
          aria-label="Delete"
        >
          ×
        </button>
        <div className="flex items-center gap-0.5">
          {onClearDate && todo.task_date ? (
            <button
              className="flex h-6 w-6 items-center justify-center rounded-md text-muted transition hover:bg-line hover:text-ink"
              onClick={(e) => {
                e.stopPropagation();
                onClearDate(todo);
              }}
              type="button"
              aria-label="Remove date"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
          ) : null}
          <button
            className="flex h-6 w-6 items-center justify-center rounded-md text-sm leading-none text-muted transition hover:bg-mint-soft hover:text-mint"
            onClick={(e) => {
              e.stopPropagation();
              onComplete(todo);
            }}
            type="button"
            aria-label="Complete"
          >
            ✓
          </button>
        </div>
      </div>

      <div className="min-w-0 text-left">
        <span
          className={`line-clamp-2 break-words text-xs font-medium text-ink ${
            todo.completed ? "line-through" : ""
          }`}
        >
          {todo.title}
        </span>
        {todo.due_date ? (
          <span
            className={`mt-1 block text-xs text-muted ${
              todo.completed ? "line-through" : ""
            }`}
          >
            Due {todo.due_date}
          </span>
        ) : null}
        {todo.content ? (
          <p
            className={`mt-0.5 line-clamp-2 whitespace-pre-line text-left text-xs text-muted ${
              todo.completed ? "line-through" : ""
            }`}
          >
            {todo.content}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function OverlayCard({ todo }: { todo: TodoRow }) {
  return (
    <div className="w-[190px] rounded-md border border-mint/30 bg-surface p-3 shadow-lg">
      <div className="truncate text-sm font-medium text-ink">{todo.title}</div>
      {todo.due_date ? (
        <div className="mt-1 text-xs text-muted">due {todo.due_date}</div>
      ) : null}
    </div>
  );
}

export default function WeekTodoCalendarPage() {
  const { userId, loading: authLoading } = useRequireAuth();
  const { appearance } = useAppearance();
  const mobileStacked = appearance.mobile;
  const desktopSideBySide = appearance.desktop;
  const [showCompleted, setShowCompleted] = useState(false);

  const [weekAnchor, setWeekAnchor] = useState<Date>(() =>
    startOfWeekSunday(clampYear2100(new Date())),
  );

  const weekStart = useMemo(() => startOfWeekSunday(weekAnchor), [weekAnchor]);
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );

  const rangeStartISO = useMemo(() => toISODate(weekStart), [weekStart]);
  const rangeEndISOExclusive = useMemo(
    () => toISODate(addDays(weekStart, 7)),
    [weekStart],
  );

  const { query, save, toggle: toggleComplete } = useTasks(userId);
  const { week: todos, backlog } = useMemo(
    () =>
      splitTodosForWeek(
        query.data?.todos ?? [],
        rangeStartISO,
        rangeEndISOExclusive,
      ),
    [query.data, rangeStartISO, rangeEndISOExclusive],
  );
  const loading = query.isPending;
  const errMsg = query.isError ? "Could not load tasks. Please refresh." : null;
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDayISO, setModalDayISO] = useState<string>(rangeStartISO);
  const [editing, setEditing] = useState<TodoRow | null>(null);
  const [draft, setDraft] = useState<DraftTodo>({
    title: "",
    content: "",
    due_date: "",
    undated: false,
  });
  const saving = save.isPending;
  const [activeTodo, setActiveTodo] = useState<TodoRow | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 7 },
    }),
  );

  const allTodos = useMemo(() => [...todos, ...backlog], [todos, backlog]);

  const todosByDay = useMemo(() => {
    const map = new Map<string, TodoRow[]>();
    for (const day of weekDays) map.set(toISODate(day), []);
    for (const t of todos) {
      if (!t.task_date || !map.has(t.task_date)) continue;
      if (!showCompleted && t.completed) continue;
      map.get(t.task_date)!.push(t);
    }
    for (const [k, v] of map) map.set(k, sortByPriority(v));
    return map;
  }, [todos, weekDays, showCompleted]);

  const visibleBacklog = useMemo(
    () => sortByPriority(backlog.filter((t) => showCompleted || !t.completed)),
    [backlog, showCompleted],
  );

  function openCreate(dayISO: string | null) {
    setEditing(null);
    setModalDayISO(dayISO ?? rangeStartISO);
    setDraft({
      title: "",
      content: "",
      due_date: "",
      undated: dayISO === null,
    });
    setModalOpen(true);
  }

  function openEdit(todo: TodoRow) {
    setEditing(todo);
    setModalDayISO(todo.task_date ?? rangeStartISO);
    setDraft({
      title: todo.title,
      content: todo.content ?? "",
      due_date: todo.due_date ?? "",
      undated: todo.task_date === null,
    });
    setModalOpen(true);
  }

  function savePositions(rows: TodoRow[]) {
    const positions = new Map(rows.map((t) => [t.id, t]));
    save.mutate({
      apply: (tasks) => tasks.map((task) => positions.get(task.id) ?? task),
      commit: () =>
        supabase.rpc("move_todos", {
          changes: rows.map(({ id, priority, task_date }) => ({
            id,
            priority,
            task_date,
          })),
        }),
    });
  }

  async function clearDate(todo: TodoRow) {
    if (!todo.task_date) return;
    const remaining = listForKey(todo.task_date).filter(
      (t) => t.id !== todo.id,
    );
    await savePositions([
      ...withReprioritized(remaining),
      ...withReprioritized([
        ...listForKey("backlog"),
        { ...todo, task_date: null },
      ]),
    ]);
  }

  function saveTodo() {
    const title = draft.title.trim();
    if (!userId || !title) return;
    const task_date = draft.undated ? null : modalDayISO;
    if (task_date && fromISODate(task_date).getFullYear() > 2100) return;
    const patch = {
      title,
      task_date,
      content: draft.content.trim() || null,
      due_date: draft.due_date || null,
      priority:
        editing && editing.task_date === task_date
          ? editing.priority
          : listForKey(task_date ?? "backlog").length + 1,
    };
    if (editing) {
      save.mutate({
        apply: (rows) =>
          rows.map((row) =>
            row.id === editing.id ? { ...row, ...patch } : row,
          ),
        commit: () =>
          supabase
            .from("todos")
            .update(patch)
            .eq("id", editing.id)
            .select("id")
            .single(),
      });
    } else {
      const row = { ...patch, user_id: userId, completed: false };
      const pending = {
        ...row,
        id: -Date.now(),
        created_at: new Date().toISOString(),
      };
      save.mutate({
        apply: (rows) => [...rows, pending],
        commit: () => supabase.from("todos").insert(row).select("id").single(),
      });
    }
    setModalOpen(false);
  }

  function deleteTodo(todo: TodoRow) {
    save.mutate({
      apply: (rows) => rows.filter((row) => row.id !== todo.id),
      commit: () =>
        supabase.from("todos").delete().eq("id", todo.id).select("id").single(),
    });
  }

  function findTodoByDnDId(id: string | number): TodoRow | null {
    const s = String(id);
    if (!s.startsWith("todo:")) return null;
    const tid = Number(s.replace("todo:", ""));
    return allTodos.find((t) => t.id === tid) ?? null;
  }

  function findContainerKey(overId: string | number): string | null {
    const s = String(overId);
    if (isDayId(s)) return isoFromDayId(s);
    if (s.startsWith("todo:")) {
      const t = findTodoByDnDId(s);
      if (!t) return null;
      return t.task_date ?? "backlog";
    }
    return null;
  }

  function listForKey(key: string): TodoRow[] {
    // Move hidden completed rows to the end so priorities remain unique.
    const rows =
      key === "backlog" ? backlog : todos.filter((t) => t.task_date === key);
    const sorted = sortByPriority([...rows]);
    return showCompleted
      ? sorted
      : [
          ...sorted.filter((t) => !t.completed),
          ...sorted.filter((t) => t.completed),
        ];
  }

  async function handleDragEnd(evt: DragEndEvent) {
    const { active, over } = evt;
    setActiveTodo(null);
    if (!over) return;

    const dragged = findTodoByDnDId(active.id);
    if (!dragged) return;

    const fromKey = dragged.task_date ?? "backlog";
    const toKey = findContainerKey(over.id);
    if (!toKey) return;

    const fromList = listForKey(fromKey);
    const toList = listForKey(toKey);

    if (fromKey === toKey) {
      const oldIndex = fromList.findIndex((t) => t.id === dragged.id);
      if (oldIndex === -1) return;
      let newIndex = oldIndex;
      const overStr = String(over.id);
      if (overStr.startsWith("todo:")) {
        const overTodo = findTodoByDnDId(overStr);
        if (overTodo) {
          newIndex = fromList.findIndex((t) => t.id === overTodo.id);
          if (newIndex === -1) newIndex = oldIndex;
        }
      } else {
        newIndex = fromList.length - 1;
      }
      if (oldIndex === newIndex) return;
      const moved = withReprioritized(arrayMove(fromList, oldIndex, newIndex));
      await savePositions(moved);
      return;
    }

    const overStr = String(over.id);
    let insertIndex = toList.length;
    if (overStr.startsWith("todo:")) {
      const overTodo = findTodoByDnDId(overStr);
      if (overTodo) {
        const idx = toList.findIndex((t) => t.id === overTodo.id);
        insertIndex = idx === -1 ? toList.length : idx;
      }
    }

    const toDate = toKey === "backlog" ? null : toKey;
    const movingTodo: TodoRow = { ...dragged, task_date: toDate };
    const newFrom = withReprioritized(
      fromList.filter((t) => t.id !== dragged.id),
    );
    const toWithout = toList.filter((t) => t.id !== dragged.id);
    const newTo = withReprioritized([
      ...toWithout.slice(0, insertIndex),
      movingTodo,
      ...toWithout.slice(insertIndex),
    ]).map((t) => ({ ...t, task_date: toDate }));

    await savePositions([...newFrom, ...newTo]);
  }

  const todayISO = toISODate(new Date());

  const weekLabel = useMemo(() => {
    const end = addDays(weekStart, 6);
    return `${prettyMD(weekStart)} – ${prettyMD(end)}, ${end.getFullYear()}`;
  }, [weekStart]);

  if (authLoading || (loading && todos.length === 0 && backlog.length === 0)) {
    return <TodoSkeleton />;
  }

  return (
    <div className="task-screen">
      <Head>
        <title>ToDo · Homebase</title>
      </Head>
      <main className="task-layout">
        {errMsg ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {errMsg}
          </div>
        ) : null}

        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={(e) => {
            const t = findTodoByDnDId(e.active.id);
            if (t) setActiveTodo(t);
          }}
          onDragCancel={() => setActiveTodo(null)}
          onDragEnd={handleDragEnd}
        >
          <header className="task-toolbar">
            <div className="task-heading">
              <h1>ToDo</h1>
              <span>{weekLabel}</span>
            </div>
            <div className="task-filters">
              <button
                type="button"
                onClick={() => setShowCompleted((v) => !v)}
                aria-pressed={showCompleted}
              >
                <ListChecks />
                {showCompleted ? "Hide" : "Show"} Completed
              </button>
              <button
                type="button"
                aria-label="Refresh"
                title="Refresh"
                onClick={() => query.refetch()}
                disabled={saving || query.isFetching}
              >
                <RefreshCw className={query.isFetching ? "animate-spin" : ""} />
                <span>Refresh</span>
              </button>
            </div>
            <div className="task-dates">
              <button
                type="button"
                aria-label="Previous week"
                onClick={() =>
                  setWeekAnchor(
                    startOfWeekSunday(clampYear2100(addDays(weekStart, -7))),
                  )
                }
              >
                <ChevronLeft />
              </button>
              <button
                type="button"
                onClick={() =>
                  setWeekAnchor(startOfWeekSunday(clampYear2100(new Date())))
                }
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next week"
                onClick={() =>
                  setWeekAnchor(
                    startOfWeekSunday(clampYear2100(addDays(weekStart, 7))),
                  )
                }
              >
                <ChevronRight />
              </button>
            </div>
          </header>
          <div className="task-board">
            <section
              aria-label="Weekly schedule"
              className="task-week"
              data-stack={mobileStacked}
              data-fit={desktopSideBySide}
            >
              {weekDays.map((day) => {
                const dayISO = toISODate(day);
                const dayTodos = todosByDay.get(dayISO) ?? [];
                const containerId = dayIdFromISO(dayISO);
                return (
                  <section
                    key={dayISO}
                    className="task-day"
                    data-today={dayISO === todayISO}
                  >
                    <button
                      className="task-day-title"
                      type="button"
                      aria-label={
                        "Add task for " + prettyDow(day) + " " + prettyMD(day)
                      }
                      onClick={() => openCreate(dayISO)}
                    >
                      <span>
                        {prettyDow(day)} <b>{prettyMD(day)}</b>
                      </span>
                      <Plus />
                    </button>
                    <SortableContext
                      items={dayTodos.map((t) => "todo:" + t.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <DroppableDayBody
                        id={containerId}
                        className="task-drop"
                        onClick={() => openCreate(dayISO)}
                      >
                        {dayTodos.map((t) => (
                          <SortableTodoCard
                            key={t.id}
                            todo={t}
                            onEdit={openEdit}
                            onDelete={deleteTodo}
                            onComplete={toggleComplete}
                            onClearDate={clearDate}
                          />
                        ))}
                      </DroppableDayBody>
                    </SortableContext>
                  </section>
                );
              })}
            </section>
            <section className="task-backlog" aria-label="Backlog">
              <header>
                <h2>
                  Backlog <span>{visibleBacklog.length}</span>
                </h2>
                <button type="button" onClick={() => openCreate(null)}>
                  <Plus /> Add task
                </button>
              </header>
              <SortableContext
                items={visibleBacklog.map((t) => "todo:" + t.id)}
                strategy={rectSortingStrategy}
              >
                <DroppableDayBody
                  id={BACKLOG_ID}
                  onClick={() => openCreate(null)}
                  className="task-drop task-pool"
                >
                  {!visibleBacklog.length && (
                    <p>Drop tasks here or click to add one</p>
                  )}
                  {visibleBacklog.map((t) => (
                    <SortableTodoCard
                      key={t.id}
                      todo={t}
                      onEdit={openEdit}
                      onDelete={deleteTodo}
                      onComplete={toggleComplete}
                    />
                  ))}
                </DroppableDayBody>
              </SortableContext>
            </section>
          </div>
          <DragOverlay>
            {activeTodo ? <OverlayCard todo={activeTodo} /> : null}
          </DragOverlay>
        </DndContext>
      </main>

      {modalOpen && (
        <Modal
          title={editing ? "Edit task" : "New task"}
          close={() => setModalOpen(false)}
        >
          <form
            className="task-editor"
            onSubmit={(event) => {
              event.preventDefault();
              saveTodo();
            }}
          >
            <div className="task-writing">
              <input
                data-focus
                required
                aria-label="Title"
                placeholder="What needs doing?"
                value={draft.title}
                onChange={(event) =>
                  setDraft({ ...draft, title: event.target.value })
                }
              />
              <textarea
                aria-label="Description"
                placeholder="Add a description…"
                rows={3}
                value={draft.content}
                onChange={(event) =>
                  setDraft({ ...draft, content: event.target.value })
                }
              />
            </div>
            <div className="hb-choice" role="group" aria-label="Task placement">
              <button
                type="button"
                aria-pressed={!draft.undated}
                onClick={() => setDraft({ ...draft, undated: false })}
              >
                <CalendarDays />
                Scheduled
              </button>
              <button
                type="button"
                aria-pressed={draft.undated}
                onClick={() => setDraft({ ...draft, undated: true })}
              >
                <Inbox />
                Backlog
              </button>
            </div>
            <div className="task-fields">
              {!draft.undated && (
                <label>
                  <span>
                    <CalendarClock />
                    Task date
                  </span>
                  <input
                    required
                    type="date"
                    value={modalDayISO}
                    onChange={(event) => setModalDayISO(event.target.value)}
                    min="1900-01-01"
                    max="2100-12-31"
                  />
                </label>
              )}
              <label>
                <span>
                  <Flag />
                  Due date
                </span>
                <input
                  type="date"
                  value={draft.due_date}
                  onChange={(event) =>
                    setDraft({ ...draft, due_date: event.target.value })
                  }
                  min="1900-01-01"
                  max="2100-12-31"
                />
              </label>
            </div>
            <footer>
              <button
                type="button"
                className="hb-secondary"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="hb-primary"
                disabled={saving || !draft.title.trim()}
              >
                {editing ? <Check /> : <Plus />}
                {editing ? "Save changes" : "Add task"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  );
}
