import { test } from "node:test";
import assert from "node:assert/strict";
import { rankHighlights, beforeEvent } from "../lib/briefing.ts";

const facts = ["1 task", "2 events", "3 interviews"];

test("unavailable models and short lists do not start a model session", async () => {
  let created = false;
  const model = {
    availability: async () => "downloadable",
    create: async () => {
      created = true;
    },
  };
  assert.equal(await rankHighlights(facts), null);
  assert.equal(await rankHighlights(facts, model), null);
  assert.equal(
    await rankHighlights(facts.slice(0, 2), {
      ...model,
      availability: async () => "available",
    }),
    null,
  );
  assert.equal(created, false);
});

test("only two distinct in-range model choices are accepted and sessions are released", async () => {
  for (const answer of [
    "[2,0]",
    "[1,1]",
    "[-1,1]",
    "[0,3]",
    "[0,1,2]",
    "[0,1.2]",
    "invented content",
    null,
  ]) {
    let released = false;
    const model = {
      availability: async () => "available",
      create: async () => ({
        prompt: async () => {
          if (answer === null) throw Error("model lost");
          return answer;
        },
        destroy: () => {
          released = true;
        },
      }),
    };
    assert.deepEqual(
      await rankHighlights(facts, model),
      answer === "[2,0]" ? [2, 0] : null,
    );
    assert.equal(released, true);
  }
});

test("task suggestions need unfinished work and a nearby event", () => {
  const now = new Date("2026-12-16T09:00:00Z");
  const after = (minutes) => new Date(+now + minutes * 60000);
  for (const minutes of [-1, 0, 14, 91])
    assert.equal(beforeEvent(2, now, after(minutes)), null);
  assert.equal(beforeEvent(0, now, after(20)), null);
  assert.match(beforeEvent(1, now, after(15)), /last to-do/);
  assert.match(beforeEvent(3, now, after(60)), /3 remaining/);
});

import { focusPlan } from "../lib/focusPlan.ts";
const day = "2026-12-19";
const plan = {
  today: day,
  minute: 9 * 60,
  events: [],
  tasks: [
    { title: "Backlog", task_date: null },
    { title: "Already done", completed: true },
    { title: "Due", due_date: day },
  ],
  ideas: [
    {
      title: "Garden",
      steps: [{ title: "Choose seeds", done: true }, { title: "Plant" }],
    },
  ],
  goals: ["Read"],
};

test("suggestions fit around overnight and adjacent meetings and do not repeat booked tasks", () => {
  const result = focusPlan({
    ...plan,
    events: [
      { title: "Due", day: "2026-12-18", endDay: day, endTime: "09:40" },
      { title: "Call", day, startTime: "10:00", endTime: "10:30" },
    ],
  });
  assert.equal(result.start, 630);
  assert.equal(result.end, 660);
  assert.deepEqual(
    result.choices.map((c) => c.title),
    ["Plant", "Read", "Backlog"],
  );
});

test("a full day, an empty bank, or late evening never suggests a calendar block", () => {
  assert.equal(
    focusPlan({ ...plan, events: [{ day, title: "Away", allDay: true }] }),
    null,
  );
  assert.equal(focusPlan({ ...plan, minute: 20 * 60 }), null);
  assert.equal(focusPlan({ ...plan, tasks: [], ideas: [], goals: [] }), null);
  assert.equal(focusPlan(plan).choices[0].title, "Due");
});
