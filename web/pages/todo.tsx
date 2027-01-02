import { TaskSchedule } from "@/components/homebase/TaskSchedule";
import { TodoMark } from "@/components/homebase/TodoMark";
import { burstConfetti } from "@/lib/confetti";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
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
  Inbox,
  Check,
  Ellipsis,
  ListChecks,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
} from "lucide-react";
import { Modal } from "@/components/homebase/Modal";
import { GuideButton, PageGuide } from "@/components/homebase/PageGuide";
import { TodoSkeleton } from "@/components/tools/Skeleton";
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
  completing = false,
}: {
  todo: TodoRow;
  onEdit: (t: TodoRow) => void;
  onDelete: (t: TodoRow) => void;
  onComplete: (t: TodoRow, source?: HTMLElement | null) => void;
  onClearDate?: (t: TodoRow) => void;
  completing?: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `todo:${todo.id}` });
  const [expanded, setExpanded] = useState(false);
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="task-row"
      data-dragging={isDragging}
      data-done={todo.completed}
      data-completing={completing || undefined}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Escape") setExpanded(false);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setExpanded(false);
      }}
    >
      <button
        type="button"
        className="task-check"
        aria-label={(todo.completed ? "Reopen " : "Complete ") + todo.title}
        aria-pressed={todo.completed}
        onClick={(event) => onComplete(todo, event.currentTarget)}
      >
        <span>
          <Check aria-hidden="true" />
        </span>
      </button>
      <button
        type="button"
        className="task-copy"
        {...attributes}
        {...listeners}
        onClick={() => onEdit(todo)}
        aria-label={"Edit " + todo.title}
      >
        <strong className="line-clamp-2">{todo.title}</strong>
        {todo.content && (
          <span className="line-clamp-2 whitespace-pre-line">
            {todo.content}
          </span>
        )}
        {todo.due_date && (
          <time
            dateTime={todo.due_date}
            data-overdue={
              !todo.completed && todo.due_date < toISODate(new Date())
            }
          >
            Due {prettyMD(fromISODate(todo.due_date))}
          </time>
        )}
      </button>
      <div className="task-menu">
        <button
          type="button"
          className="task-more"
          aria-label={"Actions for " + todo.title}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <Ellipsis />
        </button>
        <div className="task-reveal" inert={!expanded}>
          <div className="task-actions">
            {onClearDate && todo.task_date && (
              <button
                type="button"
                aria-label="Move to backlog"
                title="Move to backlog"
                onClick={() => {
                  setExpanded(false);
                  onClearDate(todo);
                }}
              >
                <Inbox />
              </button>
            )}
            <button
              type="button"
              className="task-delete"
              aria-label="Delete task"
              title="Delete task"
              onClick={() => {
                setExpanded(false);
                onDelete(todo);
              }}
            >
              <Trash2 />
            </button>
          </div>
        </div>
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
  const [showCompleted, setShowCompleted] = useState(false);
  const completedLabel = showCompleted ? "Hide Completed" : "Show Completed";

  const [{ weekStart, direction }, setWeek] = useState(() => ({
    weekStart: startOfWeekSunday(clampYear2100(new Date())),
    direction: 0,
  }));
  function changeWeek(offset: -7 | 0 | 7) {
    setWeek((current) => {
      const next = startOfWeekSunday(
        clampYear2100(offset ? addDays(current.weekStart, offset) : new Date()),
      );
      const direction = Math.sign(next.getTime() - current.weekStart.getTime());
      return direction ? { weekStart: next, direction } : current;
    });
  }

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
  const [completing, setCompleting] = useState<Set<number>>(() => new Set());
  const exitTimers = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const timers = exitTimers.current;
    return () => {
      for (const id of timers.values()) window.clearTimeout(id);
      timers.clear();
    };
  }, []);

  function handleToggle(todo: TodoRow, source?: HTMLElement | null) {
    const existingTimer = exitTimers.current.get(todo.id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      exitTimers.current.delete(todo.id);
    }

    const willComplete = !todo.completed;
    toggleComplete(todo);

    if (willComplete) {
      burstConfetti(source);
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!showCompleted && !reduced) {
        setCompleting((prev) => {
          const next = new Set(prev);
          next.add(todo.id);
          return next;
        });
        const timer = window.setTimeout(() => {
          exitTimers.current.delete(todo.id);
          setCompleting((prev) => {
            if (!prev.has(todo.id)) return prev;
            const next = new Set(prev);
            next.delete(todo.id);
            return next;
          });
        }, 520);
        exitTimers.current.set(todo.id, timer);
      }
      const shortTitle =
        todo.title.length > 40 ? todo.title.slice(0, 39) + "…" : todo.title;
      toast.success(`Completed “${shortTitle}”`, {
        duration: 4000,
        action: {
          label: "Undo",
          onClick: () => {
            const pending = exitTimers.current.get(todo.id);
            if (pending !== undefined) {
              window.clearTimeout(pending);
              exitTimers.current.delete(todo.id);
            }
            setCompleting((prev) => {
              if (!prev.has(todo.id)) return prev;
              const next = new Set(prev);
              next.delete(todo.id);
              return next;
            });
            toggleComplete({ ...todo, completed: true });
          },
        },
      });
    } else {
      setCompleting((prev) => {
        if (!prev.has(todo.id)) return prev;
        const next = new Set(prev);
        next.delete(todo.id);
        return next;
      });
    }
  }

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
      if (!showCompleted && t.completed && !completing.has(t.id)) continue;
      map.get(t.task_date)!.push(t);
    }
    for (const [k, v] of map) map.set(k, sortByPriority(v));
    return map;
  }, [todos, weekDays, showCompleted, completing]);

  const visibleBacklog = useMemo(
    () =>
      sortByPriority(
        backlog.filter(
          (t) => showCompleted || !t.completed || completing.has(t.id),
        ),
      ),
    [backlog, showCompleted, completing],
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

  const completedCount = todos.filter((t) => t.completed).length;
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
        <PageGuide
          userId={userId}
          pageId="todo"
          hideTrigger
          title="ToDo board"
          summary="Organize tasks across the week or keep undated items in your backlog. Drag any task onto a day column to schedule it."
          steps={[
            "Add tasks with a priority, due date, or repeating schedule.",
            "Drag tasks between days and the backlog to plan your week.",
            "Check items off to update your weekly progress bar.",
          ]}
          links={[
            { label: "Calendar", href: "/calendar", note: "turn unscheduled tasks into focus blocks" },
            { label: "Goals", href: "/goals", note: "completed tasks can match daily goals" },
            { label: "Home", href: "/app", note: "shows today’s tasks & overdue briefing" },
          ]}
        />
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
              <h1>
                <TodoMark />
              </h1>
              <span aria-live="polite">
                <bdi
                  key={rangeStartISO}
                  className="task-week-label"
                  data-direction={direction}
                >
                  {weekLabel}
                </bdi>
              </span>
              {todos.length > 0 && (
                <span
                  className="task-progress"
                  title="Tasks completed this week"
                >
                  <progress
                    aria-label="Weekly completion"
                    value={completedCount}
                    max={todos.length}
                  />
                  {completedCount}/{todos.length}
                </span>
              )}
            </div>
            <div className="task-filters">
              <button
                type="button"
                onClick={() => setShowCompleted((v) => !v)}
                aria-label={completedLabel}
                title={completedLabel}
                aria-pressed={showCompleted}
              >
                <ListChecks aria-hidden="true" />
                <span>{completedLabel}</span>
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
                onClick={() => changeWeek(-7)}
              >
                <ChevronLeft />
              </button>
              <button type="button" onClick={() => changeWeek(0)}>
                Today
              </button>
              <button
                type="button"
                aria-label="Next week"
                onClick={() => changeWeek(7)}
              >
                <ChevronRight />
              </button>
            </div>
          </header>
          <div className="task-board">
            <section
              key={rangeStartISO}
              data-direction={direction}
              aria-label="Weekly schedule"
              className="task-week"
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
                      <time
                        dateTime={dayISO}
                        aria-current={dayISO === todayISO ? "date" : undefined}
                      >
                        <b>{day.getDate()}</b>
                        {prettyDow(day)}
                      </time>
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
                            onComplete={handleToggle}
                            onClearDate={clearDate}
                            completing={completing.has(t.id)}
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
                <div className="flex items-center gap-1">
                  <GuideButton
                    userId={userId}
                    pageId="todo"
                    label="ToDo guide"
                    iconOnly
                    className="!h-[29px] !w-[29px] !rounded-[7px] !border-0 !bg-transparent !p-0 text-[var(--quiet)]"
                  />
                  <button type="button" onClick={() => openCreate(null)}>
                    <Plus aria-hidden="true" />
                    Add task
                  </button>
                </div>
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
                      onComplete={handleToggle}
                      completing={completing.has(t.id)}
                    />
                  ))}
                </DroppableDayBody>
              </SortableContext>
            </section>
          </div>
          <DragOverlay dropAnimation={null}>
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
            <TaskSchedule
              backlog={draft.undated}
              date={modalDayISO}
              due={draft.due_date}
              onPlacement={(undated) =>
                setDraft((prev) => ({ ...prev, undated }))
              }
              onDate={setModalDayISO}
              onDue={(due_date) => setDraft((prev) => ({ ...prev, due_date }))}
            />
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
                {editing ? "Save changes" : "Add task"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  );
}
