import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { target, protectedPage, fill } from "../extension/review.mjs";
const lever =
  "https://jobs.lever.co/example/01234567-0123-4567-abcd-123456789abc";
test("review opens a canonical application only", () => {
  assert.equal(target(lever + "?source=test"), lever + "/apply");
  assert.equal(target(lever + "/apply"), lever + "/apply");
  assert.equal(
    target("https://boards.greenhouse.io/example/jobs/345#app"),
    "https://job-boards.greenhouse.io/example/jobs/345",
  );
  for (const url of [
    "http://jobs.lever.co/example",
    lever.replace(".co/", ".co.bad/"),
    lever + "/other",
    lever.replace("jobs.", "bad@jobs."),
    "https://boards.greenhouse.io/other",
  ])
    assert.equal(target(url), undefined);
  assert.ok(
    protectedPage(
      { company: "Example", url: lever, blocks: ["Other Group"] },
      "A subsidiary of Other Group",
    ),
  );
  assert.ok(
    protectedPage({ company: "Example", url: lever, blocks: ["Example"] }, ""),
  );
  assert.doesNotMatch(
    fill.toString(),
    /requestSubmit|\.submit\(|fetch\(|localStorage/,
  );
});
test("extension requires one trusted click for each matching application", async () => {
  const source = await readFile("extension/bridge.js", "utf8");
  const sent = [],
    handlers = {};
  const window = {
    addEventListener: (name, fn) => (handlers[name] = fn),
    postMessage() {},
  };
  const location = {
    origin: "https://tools.ethanbonsall.com",
    pathname: "/career",
  };
  runInNewContext(source, {
    window,
    document: window,
    location,
    chrome: { runtime: { sendMessage: (payload) => sent.push(payload) } },
  });
  const click = (isTrusted) =>
    handlers.click({
      isTrusted,
      target: { closest: () => ({ dataset: { homebaseFill: lever } }) },
    });
  const send = (url) =>
    handlers.message({
      source: window,
      origin: location.origin,
      data: { type: "homebase-fill", payload: { url } },
    });
  click(false);
  await send(lever);
  click(true);
  await send("wrong");
  assert.equal(sent.length, 0);
  await send(lever);
  await send(lever);
  assert.equal(sent.length, 1);
});
test("newsletter installer replaces only newsletter triggers, once per Eastern day", async () => {
  const source = await readFile("public/jobs/SweList.gs", "utf8");
  const removed = [],
    calls = [];
  const builder = new Proxy(
    {},
    {
      get: (_, method) => (value) => {
        calls.push([method, value]);
        return builder;
      },
    },
  );
  const ScriptApp = {
    getProjectTriggers: () =>
      ["syncJobs", "syncSweList"].map((name) => ({
        getHandlerFunction: () => name,
      })),
    newTrigger: (name) => {
      assert.equal(name, "syncSweList");
      return builder;
    },
    deleteTrigger: (t) => removed.push(t.getHandlerFunction()),
  };
  runInNewContext(source + ";installSweList()", { ScriptApp });
  assert.deepEqual(removed, ["syncSweList"]);
  assert.deepEqual(calls, [
    ["timeBased", undefined],
    ["atHour", 17],
    ["nearMinute", 0],
    ["everyDays", 1],
    ["inTimezone", "America/New_York"],
    ["create", undefined],
  ]);
});

import { extraFields } from "../lib/reviewFields.ts";
test("Greenhouse extra questions use known education and both sponsorship answers", () => {
  const profile = {
    location: "Denver, CO, USA",
    education: [
      {
        school: "Example College",
        degree: "B.S.",
        field: "Computer Science and Mathematics",
        gradDate: "May 2027",
      },
    ],
  };
  const answers = [{ id: "screening-sponsorship-now", answer: "No" }];
  const fields = () => extraFields(profile, answers);
  assert.ok(!fields().some((q) => q.question.includes("sponsorship")));
  answers.push({ id: "screening-sponsorship-future", answer: "No" });
  assert.equal(
    fields().find((q) => q.question.includes("sponsorship")).answer,
    "No",
  );
  const mapped = Object.fromEntries(
    fields().map((q) => [q.question, q.answer]),
  );
  assert.equal(mapped.Country, "United States");
  assert.equal(mapped.Degree, "Bachelor's Degree");
  assert.equal(mapped["End date year"], "2027");
  assert.equal(mapped["Start date year"], undefined);
  assert.equal(mapped["Are you Hispanic/Latino?"], undefined);
});
