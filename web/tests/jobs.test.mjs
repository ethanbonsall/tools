import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(
  new URL("../public/jobs/Code.gs", import.meta.url),
  "utf8",
);
test("Jobs distinguishes status changes from alerts and incomplete applications", () => {
  const ctx = vm.createContext({});
  vm.runInContext(source, ctx);
  const parse = (title, snippet = "") => ctx.classifyJob(title, snippet, "");
  assert.equal(parse("Job alert for Data Scientist"), null);
  assert.equal(parse("Complete your application"), null);
  assert.equal(parse("Application received").clear, false);
  assert.equal(
    parse("Thank you for applying for Software Engineer at Example").clear,
    true,
  );
  assert.equal(
    parse("Application received", "Unfortunately we are not moving forward")
      .stage,
    "Rejected",
  );
  assert.equal(parse("Interview invitation").stage, "Interview");
  assert.equal(parse("Online assessment").stage, "Assessment");
  assert.equal(parse("Offer letter").stage, "Offer");
});
test("Only labeled messages are exported, without snippets, once after successful delivery", () => {
  const saved = { key: "test" };
  let status = 403,
    reads = 0;
  const pushes = [];
  const ctx = vm.createContext({
    LockService: {
      getUserLock: () => ({ tryLock: () => true, releaseLock() {} }),
    },
    PropertiesService: {
      getUserProperties: () => ({
        getProperty: (k) => saved[k],
        getProperties: () => saved,
        setProperties: (d) => Object.assign(saved, d),
      }),
    },
    UrlFetchApp: {
      fetch: (_, request) => {
        pushes.push(JSON.parse(request.payload).events);
        return { getResponseCode: () => status };
      },
    },
    Gmail: {
      Users: {
        Labels: { list: () => ({ labels: [{ name: "Jobs", id: "jobs" }] }) },
        Messages: {
          list: (_, opts) => {
            assert.equal(opts.labelIds.join(), "jobs");
            return { messages: [{ id: "a" }, { id: "b" }] };
          },
          get: (_, id) => {
            reads++;
            return {
              id,
              threadId: "1",
              internalDate: "12345",
              labelIds: id === "a" ? ["jobs"] : ["other"],
              snippet: "private text",
              payload: {
                headers: [{ name: "subject", value: "Application received" }],
              },
            };
          },
        },
      },
    },
  });
  vm.runInContext(source, ctx);
  ctx.syncJobs();
  assert.equal(reads, 0);
  status = 200;
  ctx.syncJobs();
  assert.deepEqual(
    pushes.at(-1).map((e) => e.id),
    ["a"],
  );
  assert.ok(!JSON.stringify(pushes).includes("private text"));
  ctx.syncJobs();
  assert.deepEqual(pushes.at(-1), []);
  assert.equal(reads, 2);
});

test("Gmail throttling checkpoints completed reads before resuming", () => {
  const saved = { key: "test" };
  const sent = [];
  let paused = false;
  const ctx = vm.createContext({
    LockService: {
      getUserLock: () => ({ tryLock: () => true, releaseLock() {} }),
    },
    PropertiesService: {
      getUserProperties: () => ({
        getProperty: (k) => saved[k],
        getProperties: () => saved,
        setProperties: (d) => Object.assign(saved, d),
      }),
    },
    UrlFetchApp: {
      fetch: (_, req) => {
        for (const item of JSON.parse(req.payload).events ?? [])
          sent.push(item.id);
        return { getResponseCode: () => 200 };
      },
    },
    Utilities: {
      sleep: (ms) => {
        assert.equal(ms, 61000);
        assert.equal(saved.seen_a, "1");
        assert.equal(saved.seen_b, undefined);
        paused = true;
      },
    },
    Gmail: {
      Users: {
        Labels: { list: () => ({ labels: [{ name: "Jobs", id: "j" }] }) },
        Messages: {
          list: () => ({ messages: [{ id: "b" }, { id: "a" }] }),
          get: (_, id) => {
            if (id === "b" && !paused) throw Error("Quota exceeded");
            return {
              id,
              threadId: id,
              internalDate: "1234",
              labelIds: ["j"],
              payload: {
                headers: [{ name: "subject", value: "Application received" }],
              },
            };
          },
        },
      },
    },
  });
  vm.runInContext(source, ctx);
  ctx.syncJobs();
  ctx.syncJobs();
  assert.deepEqual(sent, ["a", "b"]);
});
