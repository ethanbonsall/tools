import test from "node:test";
import assert from "node:assert/strict";
import {
  readIdea,
  writeIdea,
  revise,
  progress,
  orderedIdeas,
  moveIdea,
} from "../lib/ideas.ts";
const original = {
  id: 1,
  title: "Workshop",
  details: "First line\nSecond line",
};
const idea = readIdea(original);
const add = (idea, id) =>
  revise(idea, {
    kind: "step",
    step: { id, title: id, notes: "Optional notes", done: false },
  });
const check = (idea, id, done) => revise(idea, { kind: "check", id, done });
test("plain notes and malformed records stay readable", () => {
  assert.equal(writeIdea(idea), original.details);
  assert.equal(idea.status, "New");
  const details = "homebase:idea:1\n{bad";
  assert.equal(readIdea({ ...original, details }).description, details);
});
test("manual status is independent of starting a checklist", () => {
  const started = revise(idea, { kind: "status", status: "In progress" });
  assert.equal(progress(started).percent, 0);
  assert.deepEqual(
    readIdea({ ...original, details: writeIdea(started) }),
    started,
  );
  assert.equal(
    progress(revise(idea, { kind: "status", status: "Done" })).percent,
    100,
  );
});
test("steps round trip, advance to the first unchecked action, and reopen", () => {
  const plan = add(add(idea, "Choose topic"), "Book room");
  const partial = check(plan, "Choose topic", true);
  assert.equal(partial.status, "In progress");
  assert.deepEqual(progress(partial), {
    summary: "1 of 2 steps complete",
    percent: 50,
    next: "Book room",
  });
  assert.deepEqual(
    readIdea({ ...original, details: writeIdea(partial) }),
    partial,
  );
  const done = check(partial, "Book room", true);
  assert.equal(done.status, "Done");
  assert.equal(progress(done).percent, 100);
  assert.deepEqual(check(done, "Book room", false), partial);
  assert.equal(add(done, "Invite").status, "In progress");
  assert.equal(progress(plan).percent, 0);
});
test("replaying pending adds and checks never duplicates or toggles a step", () => {
  const first = check(add(idea, "Plan"), "Plan", true);
  assert.deepEqual(check(add(first, "Plan"), "Plan", true), first);
});
test("dragging reorders only visible peers, preserving hidden slots and dropping deleted ids", () => {
  const items = [-1, 6, 5, 4, 3, 2, 1].map((id) => ({ ...idea, id }));
  const order = moveIdea(items, [1, 2, 3, 4, 5, 99], [1, 3, 5], 1, 5);
  assert.deepEqual(order, [6, 3, 2, 5, 4, 1]);
  assert.deepEqual(
    orderedIdeas(
      items.filter((i) => i.id > 0),
      order,
    ).map((i) => i.id),
    [6, 3, 2, 5, 4, 1],
  );
  assert.deepEqual(
    moveIdea(items, order, [3, 5, 1], 1, 3),
    [6, 1, 2, 3, 4, 5],
  );
});
