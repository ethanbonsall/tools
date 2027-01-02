import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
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
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  GripVertical,
  Lightbulb,
  ListChecks,
  Plus,
  ChevronRight,
} from "lucide-react";
import { QuickAdd } from "@/components/homebase/QuickAdd";
import { GuideButton, PageGuide } from "@/components/homebase/PageGuide";
import { useRequireAuth } from "@/lib/auth";
import { ConfirmModal } from "@/components/homebase/ConfirmModal";
import { Modal } from "@/components/homebase/Modal";
import { Skeleton } from "@/components/tools/Skeleton";
import {
  moveIdea,
  orderedIdeas,
  progress,
  statuses,
  type Idea,
  type Status,
  type Step,
  type Change,
} from "@/lib/ideas";
import { useIdeas } from "@/lib/useIdeas";
import s from "@/styles/ideas.module.css";

function Meter({ idea }: { idea: Idea }) {
  const { percent } = progress(idea);
  return (
    <span className={s.meter} data-status={idea.status} aria-hidden="true">
      <span style={{ width: percent + "%" }} />
    </span>
  );
}

function Card({
  idea,
  open,
  movable,
}: {
  idea: Idea;
  open: () => void;
  movable: boolean;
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
    id: idea.id,
    disabled: !movable,
    transition: reduced ? null : { duration: 220, easing: "ease-out" },
    animateLayoutChanges: () => false,
  });
  const { next, summary } = progress(idea);
  return (
    <div className={s.slot} data-dragging={isDragging}>
      <article
        ref={setNodeRef}
        data-complete={idea.status === "Done"}
        style={{
          transform: CSS.Translate.toString(transform),
          transition: transition
            ? transition + ", border-color 160ms, background-color 160ms"
            : undefined,
        }}
        className={"panel " + s.card}
      >
        <button
          className={s.open}
          disabled={idea.id < 0}
          aria-label={"Open " + idea.title}
          onClick={open}
        />
        <span className={s.cardTitle}>
          <span className={s.ideaName}>
            {movable && (
              <button
                type="button"
                ref={setActivatorNodeRef}
                className={s.grip}
                {...attributes}
                {...listeners}
                aria-label={"Reorder " + idea.title}
              >
                <GripVertical />
              </button>
            )}
            <strong>{idea.title}</strong>
          </span>
          <ChevronRight aria-hidden="true" />
        </span>
        {idea.description && (
          <span className={s.preview}>{idea.description}</span>
        )}
        <span className={s.meta}>
          <span className={s.badge} data-status={idea.status}>
            {idea.status}
          </span>
          {summary}
        </span>
        {(idea.steps.length > 0 || idea.status === "Done") && (
          <Meter idea={idea} />
        )}
        {next && (
          <span className={s.next}>
            <b>Next:</b> {next}
          </span>
        )}
      </article>
    </div>
  );
}

function Fields({
  idea,
  cancel,
  submit,
  busy = false,
}: {
  idea?: Idea;
  cancel: () => void;
  submit: (title: string, description: string) => void;
  busy?: boolean;
}) {
  const [title, setTitle] = useState(idea?.title ?? "");
  const [description, setDescription] = useState(idea?.description ?? "");
  return (
    <form
      className="hb-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim() && !busy) submit(title.trim(), description);
      }}
    >
      <label>
        Title
        <input
          required
          data-focus
          autoFocus={!!idea}
          maxLength={180}
          placeholder="Give your idea a name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        What do you want to do?
        <textarea
          rows={6}
          maxLength={30000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <footer className="hb-actions">
        <button type="button" className="hb-secondary" onClick={cancel}>
          Cancel
        </button>
        <button className="hb-primary" disabled={busy || !title.trim()}>
          {idea ? "Save changes" : "Create idea"}
        </button>
      </footer>
    </form>
  );
}

function StepForm({
  step,
  close,
  apply,
}: {
  step?: Step;
  close: () => void;
  apply: (change: Change) => boolean;
}) {
  const [title, setTitle] = useState(step?.title ?? "");
  const [notes, setNotes] = useState(step?.notes ?? "");
  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (
      title.trim() &&
      apply({
        kind: "step",
        step: {
          id: step?.id ?? crypto.randomUUID(),
          title: title.trim(),
          notes: notes.trim(),
          done: step?.done ?? false,
        },
      })
    )
      close();
  }
  return (
    <form className={"hb-form " + s.stepForm} onSubmit={submit}>
      <label>
        Step title
        <input
          autoFocus
          required
          maxLength={240}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        Notes (optional)
        <textarea
          rows={2}
          maxLength={5000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      <footer className="hb-actions">
        {step && (
          <button
            type="button"
            className={s.danger}
            onClick={() => setConfirmDeleteStep(true)}
          >
            Delete step
          </button>
        )}
        <button type="button" className="hb-secondary" onClick={close}>
          Cancel
        </button>
        <button className="hb-primary" disabled={!title.trim()}>
          {step ? "Save step" : "Add step"}
        </button>
      </footer>
      {confirmDeleteStep && step && (
        <ConfirmModal
          title="Delete step?"
          message="This removes the step from your idea."
          confirmLabel="Delete step"
          danger
          onCancel={() => setConfirmDeleteStep(false)}
          onConfirm={() => {
            setConfirmDeleteStep(false);
            if (apply({ kind: "remove", id: step.id })) close();
          }}
        />
      )}
    </form>
  );
}

function Detail({
  idea,
  close,
  apply,
  remove,
}: {
  idea: Idea;
  close: () => void;
  apply: (change: Change) => boolean;
  remove: () => void;
}) {
  const [editor, setEditor] = useState<string | null>(null);
  const {hidden}=useWorkspace();
  const [taskStep,setTaskStep]=useState<Step|null>(null);
  const [pendingStatus, setPendingStatus] = useState<Status | null>(null);
  const [confirmDeleteIdea, setConfirmDeleteIdea] = useState(false);
  const stop = () => setEditor(null);
  function changeStatus(status: Status) {
    if (status === "Done" && idea.steps.some((step) => !step.done)) {
      setPendingStatus(status);
      return;
    }
    if (status === "New" && idea.steps.some((step) => step.done)) {
      setPendingStatus(status);
      return;
    }
    apply({ kind: "status", status });
  }
  return (
    <Modal
      title={idea.title}
      drawer
      close={close}
      actions={
        <label className={s.badge} data-status={idea.status}>
          <select
            aria-label="Idea status"
            value={idea.status}
            onChange={(e) => changeStatus(e.target.value as Status)}
          >
            {statuses.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" />
        </label>
      }
    >
      <div className={s.body}>
        {editor === "idea" ? (
          <Fields
            idea={idea}
            cancel={stop}
            submit={(title, description) => {
              if (apply({ kind: "edit", title, description })) stop();
            }}
          />
        ) : (
          <section>
            <div className={s.sectionHead}>
              <h3>Description</h3>
              <button disabled={!!editor} onClick={() => setEditor("idea")}>
                Edit
              </button>
            </div>
            <p className={s.description}>
              {idea.description || "No description yet."}
            </p>
          </section>
        )}
        <section>
          <div className={s.sectionHead}>
            <h3>Steps</h3>
            {editor !== "new" && (
              <button disabled={!!editor} onClick={() => setEditor("new")}>
                <Plus />
                Add step
              </button>
            )}
          </div>
          {!idea.steps.length && editor !== "new" && (
            <div className={s.first}>
              <ListChecks />
              <p>What’s the first small action?</p>
              <button
                className="hb-secondary"
                disabled={!!editor}
                onClick={() => setEditor("new")}
              >
                Add first step
              </button>
            </div>
          )}
          <ul>
            {idea.steps.map((step) => (
              <li key={step.id} className={s.step}>
                {editor === step.id ? (
                  <StepForm step={step} close={stop} apply={apply} />
                ) : (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        aria-label={step.title}
                        checked={step.done}
                        onChange={(e) =>
                          apply({
                            kind: "check",
                            id: step.id,
                            done: e.target.checked,
                          })
                        }
                      />
                      <span>
                        <Check />
                      </span>
                      <span>
                        <strong>{step.title}</strong>
                        {step.notes && <small>{step.notes}</small>}
                      </span>
                    </label>
                    {!step.done && !hidden.includes("todo") && (
                      <button disabled={!!editor} aria-label={"Create ToDo from " + step.title} onClick={()=>setTaskStep(step)}>
                        + ToDo
                      </button>
                    )}
                    <button
                      disabled={!!editor}
                      aria-label={"Edit step: " + step.title}
                      onClick={() => setEditor(step.id)}
                    >
                      Edit
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {editor === "new" && <StepForm close={stop} apply={apply} />}
          {idea.steps.length > 0 && (
            <div className={s.summary} aria-live="polite">
              {progress(idea).summary}
              <Meter idea={idea} />
            </div>
          )}
        </section>
        {taskStep && (
          <QuickAdd initial="task" preset={{
            title: taskStep.title.slice(0,180),
            notes: [idea.title,taskStep.title.length>180?taskStep.title:"",taskStep.notes].filter(Boolean).join("\n"),
          }} close={()=>setTaskStep(null)} />
        )}
        <button
          className={s.deleteIdea}
          onClick={() => setConfirmDeleteIdea(true)}
        >
          Delete idea
        </button>
      </div>
      {pendingStatus && (
        <ConfirmModal
          title={
            pendingStatus === "Done"
              ? "Mark all steps complete?"
              : "Reset all steps?"
          }
          message={
            pendingStatus === "Done"
              ? "All remaining steps for this idea will be marked complete."
              : "All completed steps for this idea will be unchecked."
          }
          confirmLabel={
            pendingStatus === "Done" ? "Mark complete" : "Reset steps"
          }
          onCancel={() => setPendingStatus(null)}
          onConfirm={() => {
            const next = pendingStatus;
            setPendingStatus(null);
            apply({ kind: "status", status: next });
          }}
        />
      )}
      {confirmDeleteIdea && (
        <ConfirmModal
          title="Delete idea?"
          message="This deletes the idea and all of its steps."
          confirmLabel="Delete idea"
          danger
          onCancel={() => setConfirmDeleteIdea(false)}
          onConfirm={() => {
            setConfirmDeleteIdea(false);
            remove();
          }}
        />
      )}
    </Modal>
  );
}

export default function IdeasPage() {
  const reduced = useReducedMotion();
  const { userId } = useRequireAuth();
  const { ideas, query, save, loading, update } = useIdeas();
  const [filter, setFilter] = useState<Status | "All">("All");
  const [selected, select] = useState<number | "new" | null>(null);
  const { ideaOrder, update: updateWorkspace } = useWorkspace();
  const [drop, setDrop] = useState<{ before?: number[]; order: number[] } | null>(null);
  const displayedOrder = drop && drop.before === ideaOrder ? drop.order : ideaOrder ?? [];

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const current = ideas.find((i) => i.id === selected);
  const visible = orderedIdeas(ideas, displayedOrder).filter(
    (i) => filter === "All" || i.status === filter,
  );
  const visibleIds = visible.filter((i) => i.id > 0).map((i) => i.id);
  const close = () => select(null);

  function reorder({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = Number(active.id);
    const to = Number(over.id);
    if (!visibleIds.includes(from) || !visibleIds.includes(to)) return;
    const nextOrder = moveIdea(ideas, displayedOrder, visibleIds, from, to);
    setDrop({ before: ideaOrder, order: nextOrder });
    updateWorkspace({ ideaOrder: nextOrder });
  }
  return (
    <main className={"hb-page hb-ideas " + s.page}>
      <Head>
        <title>Ideas · Homebase</title>
      </Head>
      <header className="hb-title">
        <h1>
          Ideas {query.data && <span className={s.count}>{ideas.length}</span>}
        </h1>
        <button
          className="hb-primary"
          disabled={!query.data || save.isPending}
          onClick={() => select("new")}
        >
          <Plus />
          New idea
        </button>
      </header>
      <PageGuide userId={userId} pageId="ideas" />
      <div className={s.filters} role="group" aria-label="Filter ideas">
        {(["All", ...statuses] as const).map((label) => (
          <button
            key={label}
            aria-pressed={filter === label}
            onClick={() => setFilter(label)}
          >
            {label}
            {filter === label && (
              <motion.span
                aria-hidden="true"
                className={s.underline}
                layoutId={reduced ? undefined : "ideas-filter-underline"}
                transition={{ type: "spring", stiffness: 520, damping: 38 }}
              />
            )}
          </button>
        ))}
      </div>
      {loading || query.isPending ? (
        <div className={s.grid} aria-busy="true" aria-label="Loading ideas">
          {[1, 2, 3].map((n) => (
            <div key={n} className="panel flex min-h-[185px] flex-col gap-3 p-5">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-auto h-4 w-20" />
            </div>
          ))}
        </div>
      ) : query.isLoadingError ? (
        <button className="hb-secondary" onClick={() => query.refetch()}>
          Retry loading ideas
        </button>
      ) : visible.length ? (
        <DndContext
          id="ideas-grid"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={reorder}
        >
          <div className={s.grid}>
            <SortableContext
              items={visible.map((idea) => idea.id)}
              strategy={rectSortingStrategy}
            >
              {visible.map((idea) => (
                <Card
                  key={idea.id}
                  idea={idea}
                  open={() => select(idea.id)}
                  movable={idea.id > 0 && visibleIds.length > 1}
                />
              ))}
            </SortableContext>
          </div>
        </DndContext>
      ) : (
        <div className={"hb-empty " + s.empty}>
          <Lightbulb />
          <h2>{ideas.length ? "No ideas in this view" : "No ideas yet"}</h2>
          {ideas.length ? (
            <button className="hb-secondary" onClick={() => setFilter("All")}>
              Show all ideas
            </button>
          ) : (
            <p>Start with a title. Add the steps as you go.</p>
          )}
        </div>
      )}
      {selected === "new" && (
        <Modal title="New idea" close={close}>
          <Fields
            cancel={close}
            busy={save.isPending}
            submit={(title, description) => {
              save.mutate(
                { item: { id: -Date.now(), title, details: description } },
                {
                  onSuccess: (id) => {
                    setFilter("All");
                    select((previous) => (previous === "new" ? id : previous));
                  },
                },
              );
            }}
          />
        </Modal>
      )}
      <AnimatePresence>
        {current && (
          <Detail
            key={current.id}
            idea={current}
            close={close}
            apply={(change) => update(current, change)}
            remove={() => {
              const item = query.data?.find((row) => row.id === current.id);
              if (item) {
                save.mutate({ item, remove: true });
                close();
              }
            }}
          />
        )}
      </AnimatePresence>
      <div className="mt-auto flex justify-end pt-4">
        <GuideButton userId={userId} pageId="ideas" label="Show page overview" />
      </div>
    </main>
  );
}
