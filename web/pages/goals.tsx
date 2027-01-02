import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useWorkspace } from "@/lib/workspace";
import Head from "next/head";
import {
  useLayoutEffect,
  useState,
  useRef,
  useId,
  type FormEvent,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  GripVertical,
  Plus,
  Minus,
  Target,
} from "lucide-react";
import { SavingsBank } from "@/components/homebase/SavingsBank";
import { GuideButton, PageGuide } from "@/components/homebase/PageGuide";
import { ConfirmModal } from "@/components/homebase/ConfirmModal";
import { Modal } from "@/components/homebase/Modal";
import { Skeleton } from "@/components/tools/Skeleton";
import { useRequireAuth } from "@/lib/auth";
import { useToday } from "@/lib/useToday";
import { useGoals } from "@/lib/useGoals";
import {
  categories,
  orderedGoals,
  moveGoal,
  frequencies,
  progress,
  newSeries,
  trackingFor,
  canCheck,
  controlFor,
  sliderStep,
  type Category,
  type Frequency,
  type Definition,
  type Goal,
  type Log,
} from "@/lib/goals";
import shared from "@/styles/ideas.module.css";
import s from "@/styles/goals.module.css";

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });
const date = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const completion = {
  Daily: "Done today",
  Weekly: "Done this week",
  "One-time": "Completed",
};
const format = (amount: number, unit: string) =>
  [number.format(amount), unit].filter(Boolean).join(" ");
const fresh: Definition = {
  goal_title: "",
  description: "",
  category: "Personal",
  frequency: "One-time",
  tracking: "Completion only",
  unit: "",
  target_amount: 1,
};

function Toggle<T extends string>({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: readonly T[];
  value: T;
  change: (value: T) => void;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className={s.switcher}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => change(option)}
          >
            {option === value && (
              <motion.span
                aria-hidden="true"
                className={s.active}
                layoutId={reduced ? undefined : id}
                transition={{ type: "spring", stiffness: 510, damping: 38 }}
              />
            )}
            {option}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function GoalForm({
  goal,
  cancel,
  submit,
  busy,
}: {
  goal?: Goal;
  cancel: () => void;
  submit: (goal: Goal) => void;
  busy: boolean;
}) {
  const [draft, set] = useState<Definition>(goal ?? fresh);
  const [amount, setAmount] = useState(String(draft.target_amount));
  const [pendingReset, setPendingReset] = useState<Goal | null>(null);
  const target = Number(amount);
  const valid =
    !!draft.goal_title.trim() &&
    target > 0 &&
    target < 1e12 &&
    Number(target.toFixed(4)) === target;
  function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !valid) return;
    const definition = {
      ...draft,
      goal_title: draft.goal_title.trim(),
      description: draft.description.trim(),
      tracking: trackingFor(target),
      target_amount: target,
      unit: draft.unit.trim(),
    };
    const reset = goal && newSeries(goal, definition);
    const nextGoal: Goal = {
      ...definition,
      id: goal?.id ?? -Date.now(),
      series: goal && !reset ? goal.series : crypto.randomUUID(),
      logs: goal?.logs ?? [],
      initial: goal?.initial ?? 0,
      initialDate: goal?.initialDate ?? null,
    };
    if (reset && (goal.logs.length || goal.initial)) {
      setPendingReset(nextGoal);
      return;
    }
    submit(nextGoal);
  }
  return (
    <form className={"hb-form " + s.form} onSubmit={save}>
      <label>
        Name
        <input
          required
          data-focus
          value={draft.goal_title}
          maxLength={180}
          placeholder="What’s your goal?"
          onChange={(e) => set({ ...draft, goal_title: e.target.value })}
        />
      </label>
      <label>
        Description (optional)
        <textarea
          rows={3}
          maxLength={10000}
          value={draft.description}
          onChange={(e) => set({ ...draft, description: e.target.value })}
        />
      </label>
      <Toggle
        label="Category"
        options={categories}
        value={draft.category}
        change={(category) => set({ ...draft, category })}
      />
      <Toggle
        label="Frequency"
        options={frequencies}
        value={draft.frequency}
        change={(frequency) => set({ ...draft, frequency })}
      />
      <div className={s.pair}>
        <label>
          Target
          <input
            type="number"
            inputMode="decimal"
            min="0.0001"
            max="999999999999.9999"
            step="0.0001"
            required
            value={amount}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label>
          Unit (optional)
          <input
            maxLength={36}
            value={draft.unit}
            placeholder={
              draft.category === "Financial" ? "USD" : "workouts, minutes"
            }
            onChange={(e) => set({ ...draft, unit: e.target.value })}
          />
        </label>
      </div>
      <footer className="hb-actions">
        <button className="hb-secondary" type="button" onClick={cancel}>
          Cancel
        </button>
        <button className="hb-primary" disabled={busy || !valid}>
          {goal ? "Save changes" : "Create goal"}
        </button>
      </footer>
      {pendingReset && (
        <ConfirmModal
          title="Start a fresh total?"
          message="Changing the frequency or unit starts a fresh total. Previous progress stays in history."
          confirmLabel="Continue"
          busy={busy}
          onCancel={() => setPendingReset(null)}
          onConfirm={() => {
            const next = pendingReset;
            setPendingReset(null);
            submit(next);
          }}
        />
      )}
    </form>
  );
}

type RecordProgress = (goal: Goal, amount: number, slot: number | null) => void;
function TotalControl({
  goal,
  current,
  commit,
}: {
  goal: Goal;
  current: number;
  commit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft === null ? current : Number(draft);
  const limit = 999999999999.9999;
  const valid =
    draft !== "" &&
    value >= 0 &&
    value <= limit &&
    Number(value.toFixed(4)) === value;
  function save(offset: number) {
    if (valid) commit(Math.min(limit, Math.max(0, value + offset)));
    setDraft(null);
  }
  return (
    <>
      <div className={s.total}>
        <input
          type="number"
          inputMode="decimal"
          step="0.0001"
          min="0"
          max={limit}
          disabled={goal.id < 0}
          aria-label={"Current total for " + goal.goal_title}
          style={{
            width: Math.max(4.5, String(draft ?? current).length + 2) + "ch",
          }}
          value={draft ?? current}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft !== null) save(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (valid) e.currentTarget.blur();
              else e.currentTarget.reportValidity();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setDraft(null);
            }
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              save(e.key === "ArrowUp" ? 1 : -1);
            }
          }}
        />
        <span>of {format(goal.target_amount, goal.unit)}</span>
      </div>
      <div className={s.adjust}>
        <button
          type="button"
          aria-label={"Decrease " + goal.goal_title + " by 1"}
          disabled={!valid || value <= 0 || goal.id < 0}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => save(-1)}
        >
          <Minus />
        </button>
        <button
          type="button"
          aria-label={"Increase " + goal.goal_title + " by 1"}
          disabled={!valid || value >= limit || goal.id < 0}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => save(1)}
        >
          <Plus />
        </button>
      </div>
    </>
  );
}

function AmountControl({
  goal,
  current,
  log,
}: {
  goal: Goal;
  current: number;
  log: RecordProgress;
}) {
  const [amount, setAmount] = useState("");
  const value = Number(amount);
  const valid =
    goal.id > 0 &&
    value > 0 &&
    value < 1e12 &&
    Number(value.toFixed(4)) === value;
  const allowAdd = valid && current + value < 1e12;
  function apply(sign: number) {
    if (!valid || (sign < 0 ? value > current : !allowAdd)) return;
    log(goal, sign * value, null);
    setAmount("");
  }
  return (
    <form
      className={s.amount}
      onSubmit={(e) => {
        e.preventDefault();
        apply(1);
      }}
    >
      <input
        type="number"
        inputMode="decimal"
        min="0.0001"
        step="0.0001"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        aria-label={"Amount for " + goal.goal_title}
        placeholder="Amount"
      />
      <button
        type="button"
        className="hb-secondary"
        disabled={!valid || value > current}
        onClick={() => apply(-1)}
      >
        Subtract
      </button>
      <button type="submit" className="hb-primary" disabled={!allowAdd}>
        Add
      </button>
    </form>
  );
}

function Completion({
  done,
  frequency,
}: {
  done: boolean;
  frequency: Frequency;
}) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {done && (
        <motion.span
          key="complete"
          className={s.done}
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
        >
          <motion.span
            className={s.seal}
            aria-hidden="true"
            initial={reduced ? false : { scale: 0.3 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 470, damping: 13 }}
          >
            <CircleCheck />
            {!reduced &&
              Array.from({ length: 14 }, (_, i) => {
                const angle = (i / 14) * Math.PI * 2;
                const radius = i % 2 ? 28 : 43;
                const x = Math.cos(angle) * radius;
                const y = Math.sin(angle) * radius - 12;
                return (
                  <motion.i
                    key={i}
                    initial={{ opacity: 0, scale: 0.3, x: 0, y: 0, rotate: 0 }}
                    animate={{
                      opacity: [0, 1, 1, 0],
                      scale: [0.3, 1, 0.9, 0.5],
                      x: [0, x * 0.5, x * 0.9, x],
                      y: [0, y * 0.75, y, y + 16],
                      rotate: 180 + i * 37,
                    }}
                    transition={{
                      duration: 0.62,
                      delay: 0.04 + (i % 3) * 0.025,
                      times: [0, 0.22, 0.6, 1],
                      ease: "easeOut",
                    }}
                  />
                );
              })}
          </motion.span>
          {completion[frequency]}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function Tracker({
  goal,
  state,
  log,
  panel = false,
}: {
  goal: Goal;
  state: ReturnType<typeof progress>;
  log: RecordProgress;
  panel?: boolean;
}) {
  const { slots, slotIds, current } = state;
  const [preview, setPreview] = useState<number | null>(null);
  const dragging = useRef(false);
  const shown = preview ?? current;
  const target = goal.target_amount;
  const done = shown >= target;
  const fraction = Math.min(1, shown / target);
  const simple = goal.tracking === "Completion only";
  const control = controlFor(target);
  const financial = goal.category === "Financial";
  const numeric = control !== "boxes";
  function commit(value: number) {
    dragging.current = false;
    setPreview(null);
    const delta = Number((value - current).toFixed(4));
    if (delta) log(goal, delta, null);
  }

  return (
    <div className={s.tracker} data-done={done}>
      {panel && financial && (
        <SavingsBank
          total={shown}
          fraction={fraction}
          immediate={preview !== null}
        />
      )}
      <div className={s.summary} aria-live="polite">
        {numeric ? (
          <TotalControl goal={goal} current={shown} commit={commit} />
        ) : !done && !simple ? (
          <span>
            {number.format(shown)} of {target} completed
          </span>
        ) : null}
        {panel && !numeric && (
          <Completion done={current >= target} frequency={goal.frequency} />
        )}
      </div>
      {control === "slider" ? (
        <div className={s.slider} data-dragging={preview !== null}>
          <div className={s.rail} aria-hidden="true">
            <span style={{ width: fraction * 100 + "%" }} />
          </div>
          <input
            type="range"
            min="0"
            max={target}
            disabled={goal.id < 0}
            step={sliderStep(target, financial)}
            value={Math.min(target, shown)}
            aria-label={"Progress for " + goal.goal_title}
            aria-valuetext={format(shown, goal.unit)}
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onChange={(e) =>
              dragging.current
                ? setPreview(e.currentTarget.valueAsNumber)
                : commit(e.currentTarget.valueAsNumber)
            }
            onPointerUp={(e) => {
              if (dragging.current && preview !== null)
                commit(e.currentTarget.valueAsNumber);
              dragging.current = false;
            }}
            onPointerCancel={() => {
              dragging.current = false;
              setPreview(null);
            }}
            onBlur={() => {
              if (preview !== null) commit(preview);
              dragging.current = false;
            }}
          />
        </div>
      ) : control === "amount" ? (
        <div className={s.bar}>
          <span style={{ width: fraction * 100 + "%" }} />
        </div>
      ) : (
        <div className={s.boxes}>
          {Array.from({ length: goal.target_amount }, (_, i) => i + 1).map(
            (slot) => (
              <label key={slot}>
                <input
                  type="checkbox"
                  disabled={goal.id < 0}
                  checked={slots.has(slot)}
                  aria-label={
                    simple
                      ? "Mark complete: " + goal.goal_title
                      : goal.goal_title +
                        ", " +
                        goal.unit +
                        " " +
                        slot +
                        " of " +
                        goal.target_amount
                  }
                  onChange={(e) =>
                    log(
                      goal,
                      e.target.checked ? 1 : -1,
                      slotIds.get(slot) ?? slot,
                    )
                  }
                />
                <span>
                  <Check aria-hidden="true" />
                </span>
                {simple && "Mark complete"}
              </label>
            ),
          )}
        </div>
      )}
      {panel && numeric && (
        <div className={s.result} aria-live="polite">
          <Completion done={current >= target} frequency={goal.frequency} />
          <span className={s.percent}>
            {Math.floor(fraction * 100)}% complete
          </span>
        </div>
      )}
      {panel && numeric && (
        <AmountControl goal={goal} current={current} log={log} />
      )}
    </div>
  );
}

function History({ goal }: { goal: Goal }) {
  const [limit, setLimit] = useState(20);
  return (
    <section className={s.history}>
      <h3>Progress history</h3>
      {!goal.logs.length && !goal.initial && (
        <p>Progress will appear here as you log it.</p>
      )}
      <ol>
        {goal.logs
          .slice(-limit)
          .reverse()
          .map((log) => (
            <li key={log.event_id}>
              <div>
                <time dateTime={log.logged_on}>
                  {date.format(new Date(log.logged_on + "T12:00"))}
                </time>
                <small>
                  {log.frequency}
                  {log.series !== goal.series ? " · Previous settings" : ""}
                </small>
              </div>
              <span>
                {log.slot === null
                  ? (log.amount > 0 ? "+" : "") + format(log.amount, log.unit)
                  : log.unit || log.slot > 1 || goal.tracking === "Checkboxes"
                    ? "Box " +
                      log.slot +
                      (log.amount > 0 ? " checked" : " unchecked")
                    : log.amount > 0
                      ? "Completed"
                      : "Reopened"}
              </span>
            </li>
          ))}
        {goal.initial > 0 && limit >= goal.logs.length && (
          <li>
            <div>
              Starting progress
              {goal.initialDate && <small>{goal.initialDate}</small>}
            </div>
            {number.format(goal.initial)}
          </li>
        )}
      </ol>
      {goal.logs.length > limit && (
        <button className="hb-secondary" onClick={() => setLimit(limit + 20)}>
          Show earlier entries
        </button>
      )}
    </section>
  );
}

const sameStatus: CollisionDetection = (args) =>
  closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter(
      (c) => c.data.current?.done === args.active.data.current?.done,
    ),
  });

function GoalCard({
  goal: g,
  state,
  day,
  log,
  detail,
  movable,
  layoutKey,
}: {
  goal: Goal;
  state: ReturnType<typeof progress>;
  day: string;
  log: RecordProgress;
  detail: (id: number) => void;
  movable: boolean;
  layoutKey: string;
}) {
  const reduced = useReducedMotion();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: g.id,
    data: { done: state.done },
    disabled: !movable,
    transition: reduced ? null : { duration: 220, easing: "ease-out" },
    animateLayoutChanges: () => false,
  });
  const slot = useRef<HTMLDivElement>(null);
  const previous = useRef<{
    left: number;
    top: number;
    done: boolean;
    key: string;
  } | null>(null);
  const animation = useRef<Animation | null>(null);
  // Measure the grid slot, never the drag transform on the inner card.
  useLayoutEffect(() => {
    const node = slot.current!;
    const before = previous.current;
    const left = node.offsetLeft,
      top = node.offsetTop;
    previous.current = { left, top, done: state.done, key: layoutKey };
    if (!before || before.key === layoutKey || reduced) return;
    animation.current?.cancel();
    const dx = before.left - left,
      dy = before.top - top;
    if (!dx && !dy) return;
    // Let neighbours slide into the gap without painting the outgoing card
    // over them. Reveal it at its destination as the gap closes.
    animation.current = node.animate(
      before.done !== state.done
        ? [
            { transform: "scale(.97)", opacity: 0, offset: 0 },
            { transform: "scale(.97)", opacity: 0, offset: 0.36 },
            { transform: "scale(1)", opacity: 1 },
          ]
        : [
            { transform: `translate(${dx}px,${dy}px)` },
            { transform: "translate(0,0)" },
          ],
      {
        duration: 280,
        easing:
          before.done !== state.done
            ? "ease-in-out"
            : "cubic-bezier(.2,.75,.25,1)",
      },
    );
  });
  return (
    <div ref={slot} className={s.slot} data-dragging={isDragging}>
      <article
        data-complete={state.done}
        ref={setNodeRef}
        style={{
          transform: CSS.Translate.toString(transform),
          transition: transition
            ? transition + ", border-color 160ms"
            : undefined,
        }}
        className={"panel " + s.card}
      >
        <button
          className={s.open}
          disabled={g.id < 0}
          aria-label={"Open " + g.goal_title}
          onClick={() => detail(g.id)}
        />
        <div className={s.heading}>
          <div>
            <div className={s.goalName}>
              {movable && (
                <button
                  type="button"
                  ref={setActivatorNodeRef}
                  className={s.grip}
                  {...attributes}
                  {...listeners}
                  aria-label={"Reorder " + g.goal_title}
                >
                  <GripVertical />
                </button>
              )}
              <h2>{g.goal_title}</h2>
            </div>
            <p className={s.meta}>
              {g.category} · {g.frequency}
              {g.tracking !== "Completion only" &&
                canCheck(g.target_amount) &&
                " · " + format(g.target_amount, g.unit)}
            </p>
          </div>
          <div className={s.cardStatus} aria-live="polite">
            <ChevronRight aria-hidden="true" />
            <Completion done={state.done} frequency={g.frequency} />
          </div>
        </div>
        <Tracker goal={g} state={state} log={log} key={day} />
      </article>
    </div>
  );
}

export default function GoalsPage() {
  const { userId, loading } = useRequireAuth();
  const { items, query, save } = useGoals();
  const day = useToday();
  const reduced = useReducedMotion();
  const [frequency, setFrequency] = useState<"All" | Frequency>("All");
  const [category, setCategory] = useState<"All" | Category>("All");
  const [panel, setPanel] = useState<{
    id: number;
    mode: "detail" | "edit" | "create";
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const goal = items.find((g) => g.id === panel?.id);
  const close = () => setPanel(null);
  const detail = (id: number) => setPanel({ id, mode: "detail" });
  const { goalOrder, update } = useWorkspace();
  // Bridge the drag-end render until the query observer publishes the new order.
  const [drop, setDrop] = useState<{
    before?: number[];
    order: number[];
  } | null>(null);
  const displayedOrder =
    drop && drop.before === goalOrder ? drop.order : (goalOrder ?? []);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const visible = orderedGoals(items, displayedOrder, day).filter(
    ({ goal: g }) =>
      (frequency === "All" || frequency === g.frequency) &&
      (category === "All" || category === g.category),
  );
  const groups: number[][] = [[], []];
  for (const { goal, state } of visible) {
    if (goal.id > 0) groups[Number(state.done)].push(goal.id);
  }
  // Only animate automatic moves when the set of completed goals changes.
  const layoutKey = groups[1]
    .slice()
    .sort((a, b) => a - b)
    .join(",");
  function reorder({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;

    const from = Number(active.id);
    const to = Number(over.id);

    const group = groups.find((ids) => ids.includes(from) && ids.includes(to));

    if (!group) return;

    const nextOrder = moveGoal(items, displayedOrder, group, from, to);

    setDrop({ before: goalOrder, order: nextOrder });

    update({ goalOrder: nextOrder });
  }
  const reset = () => {
    setFrequency("All");
    setCategory("All");
  };
  const log: RecordProgress = (g, amount, slot) => {
    const event: Log = {
      event_id: crypto.randomUUID(),
      goal_id: g.id,
      series: g.series,
      logged_on: day,
      frequency: g.frequency,
      unit: g.unit,
      amount,
      slot,
    };
    save.mutate({ kind: "log", log: event });
  };
  const submit = (g: Goal) =>
    save.mutate(
      { kind: "save", goal: g },
      {
        onSuccess: () => {
          if (
            (frequency !== "All" && frequency !== g.frequency) ||
            (category !== "All" && category !== g.category)
          )
            reset();
          if (g.id > 0)
            setPanel((prev) =>
              prev?.mode === "edit" && prev.id === g.id
                ? { id: g.id, mode: "detail" }
                : prev,
            );
          else setPanel((prev) => (prev?.mode === "create" ? null : prev));
        },
      },
    );
  const drawer = panel && panel.mode !== "create";
  return (
    <main className={"hb-page hb-handoff hb-goals " + shared.page}>
      <Head>
        <title>Goals · Homebase</title>
      </Head>
      <header className="hb-title">
        <h1>
          Goals{" "}
          {!query.isPending && (
            <span className={shared.count}>{items.length}</span>
          )}
        </h1>
        <button
          className="hb-primary"
          disabled={loading || query.isPending || query.isLoadingError}
          onClick={() => setPanel({ mode: "create", id: 0 })}
        >
          <Plus />
          New goal
        </button>
      </header>
      <PageGuide userId={userId} pageId="goals" />
      <div
        className={shared.filters + " " + s.filters}
        role="group"
        aria-label="Filter goals"
      >
        {(["All", ...frequencies] as const).map((f) => (
          <button
            key={f}
            aria-pressed={frequency === f}
            onClick={() => setFrequency(f)}
          >
            {f}
            {frequency === f && (
              <motion.span
                aria-hidden="true"
                className={shared.underline}
                layoutId={reduced ? undefined : "goal-filter"}
                transition={{ type: "spring", stiffness: 520, damping: 38 }}
              />
            )}
          </button>
        ))}
        <label className={s.category}>
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value as Category | "All")}
          >
            <option value="All">All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
      </div>
      {loading || query.isPending ? (
        <div className={shared.grid} aria-busy="true" aria-label="Loading goals">
          {[1, 2, 3].map((n) => (
            <div key={n} className="panel flex min-h-[208px] flex-col gap-3 p-5">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="mt-auto h-2 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ))}
        </div>
      ) : query.isLoadingError ? (
        <button className="hb-secondary" onClick={query.refetch}>
          Retry loading goals
        </button>
      ) : visible.length ? (
        <DndContext
          id="goals-grid"
          sensors={sensors}
          collisionDetection={sameStatus}
          onDragEnd={reorder}
        >
          <div className={shared.grid}>
            <SortableContext
              items={visible.map(({ goal }) => goal.id)}
              strategy={rectSortingStrategy}
            >
              {visible.map(({ goal, state }) => (
                <GoalCard
                  key={goal.id}
                  goal={goal}
                  state={state}
                  day={day}
                  log={log}
                  detail={detail}
                  movable={goal.id > 0 && groups[Number(state.done)].length > 1}
                  layoutKey={layoutKey}
                />
              ))}
            </SortableContext>
          </div>
        </DndContext>
      ) : (
        <div className={"hb-empty " + shared.empty}>
          <Target />
          <h2>{items.length ? "No goals in this view" : "No goals yet"}</h2>
          {items.length ? (
            <button className="hb-secondary" onClick={reset}>
              Show all goals
            </button>
          ) : (
            <p>Choose a habit to repeat or a milestone to reach.</p>
          )}
        </div>
      )}
      {panel?.mode === "create" && (
        <Modal title="New goal" close={close}>
          <GoalForm cancel={close} submit={submit} busy={save.isPending} />
        </Modal>
      )}
      <AnimatePresence>
        {goal && drawer && (
          <Modal
            key={goal.id}
            drawer
            title={panel.mode === "edit" ? "Edit goal" : goal.goal_title}
            close={close}
            actions={
              panel.mode === "detail" && (
                <button
                  className="hb-secondary"
                  onClick={() => setPanel({ id: goal.id, mode: "edit" })}
                >
                  Edit
                </button>
              )
            }
          >
            {panel.mode === "edit" ? (
              <GoalForm
                goal={goal}
                cancel={() => detail(goal.id)}
                submit={submit}
                busy={save.isPending}
              />
            ) : (
              <div className={s.body}>
                <p className={s.meta}>
                  {goal.category} · {goal.frequency}
                  {goal.tracking !== "Completion only" &&
                    canCheck(goal.target_amount) &&
                    " · " + format(goal.target_amount, goal.unit)}
                </p>
                {goal.description && (
                  <p className={s.description}>{goal.description}</p>
                )}
                <Tracker
                  key={day}
                  panel
                  goal={goal}
                  state={progress(goal, day)}
                  log={log}
                />
                <History goal={goal} />
                <button
                  className={shared.deleteIdea}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete goal
                </button>
              </div>
            )}
          </Modal>
        )}
      </AnimatePresence>
      {confirmDelete && goal && (
        <ConfirmModal
          title="Delete goal?"
          message="This deletes the goal and its progress history."
          confirmLabel="Delete goal"
          danger
          busy={save.isPending}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            save.mutate({ kind: "delete", goal });
            setConfirmDelete(false);
            close();
          }}
        />
      )}
      <div className="mt-auto flex justify-end pt-4">
        <GuideButton userId={userId} pageId="goals" label="Show page overview" />
      </div>
    </main>
  );
}
