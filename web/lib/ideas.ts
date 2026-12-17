export const statuses = ["New", "In progress", "Done"] as const;
export type Status = (typeof statuses)[number];
export type Step = { id: string; title: string; notes: string; done: boolean };
export type Idea = {
  id: number;
  title: string;
  description: string;
  status: Status;
  steps: Step[];
};

// Plain notes from Quick Add and older versions are still valid ideas.
const prefix = "homebase:idea:1\n";
export function readIdea({
  id,
  title,
  details,
}: {
  id: number;
  title: string;
  details: string;
}): Idea {
  if (details.startsWith(prefix)) {
    try {
      const { description, status, steps } = JSON.parse(
        details.slice(prefix.length),
      );
      if (
        typeof description === "string" &&
        statuses.includes(status) &&
        Array.isArray(steps) &&
        steps.every(
          (step) =>
            typeof step?.id === "string" &&
            typeof step.title === "string" &&
            typeof step.notes === "string" &&
            typeof step.done === "boolean",
        )
      ) {
        return { id, title, description, status, steps };
      }
    } catch {
      /* Preserve malformed notes verbatim. */
    }
  }
  return { id, title, description: details, status: "New", steps: [] };
}

export function writeIdea({ description, status, steps }: Idea) {
  if (status === "New" && !steps.length && !description.startsWith(prefix))
    return description;
  return prefix + JSON.stringify({ description, status, steps });
}

export function progress({ steps, status }: Idea) {
  const count = steps.filter((step) => step.done).length;
  return {
    summary: steps.length
      ? count + " of " + steps.length + " steps complete"
      : "No steps yet",
    percent:
      status === "Done" ? 100 : steps.length ? (count / steps.length) * 100 : 0,
    next: steps.find((step) => !step.done)?.title,
  };
}

export type Change =
  | { kind: "edit"; title: string; description: string }
  | { kind: "status"; status: Status }
  | { kind: "step"; step: Step }
  | { kind: "remove"; id: string }
  | { kind: "check"; id: string; done: boolean };

export function revise(idea: Idea, change: Change): Idea {
  if (change.kind === "edit")
    return { ...idea, title: change.title, description: change.description };
  if (change.kind === "status") {
    const status = change.status;
    return {
      ...idea,
      status,
      steps:
        status === "In progress"
          ? idea.steps
          : idea.steps.map((step) => ({ ...step, done: status === "Done" })),
    };
  }
  let steps = idea.steps;
  if (change.kind === "remove") steps = steps.filter((s) => s.id !== change.id);
  if (change.kind === "check")
    steps = steps.map((s) =>
      s.id === change.id ? { ...s, done: change.done } : s,
    );
  if (change.kind === "step") {
    if (steps.some((s) => s.id === change.step.id))
      return {
        ...idea,
        steps: steps.map((s) =>
          s.id === change.step.id ? { ...change.step, done: s.done } : s,
        ),
      };
    steps = [...steps, change.step];
  }
  const complete = steps.length > 0 && steps.every((s) => s.done);
  const status = complete
    ? "Done"
    : idea.status === "New" && !steps.some((s) => s.done)
      ? "New"
      : "In progress";
  return { ...idea, steps, status };
}

export function orderedIdeas(items: Idea[], order: number[]) {
  const rank = new Map(order.map((id, index) => [id, index]));
  return items
    .slice()
    .sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1));
}

export function moveIdea(
  items: Idea[],
  order: number[],
  group: number[],
  from: number,
  to: number,
) {
  const ids = items.filter((i) => i.id > 0).map((i) => i.id);
  const existing = new Set(ids);
  const ranked = new Set(order);
  const base = [
    ...ids.filter((id) => !ranked.has(id)),
    ...order.filter((id) => existing.has(id)),
  ];
  const moved = group.slice();
  moved.splice(group.indexOf(to), 0, ...moved.splice(group.indexOf(from), 1));
  const slots = new Set(group);
  let next = 0;
  return base.map((id) => (slots.has(id) ? moved[next++] : id));
}
