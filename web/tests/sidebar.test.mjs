import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { currentDrafts, dailyQuestions } from "../lib/answerQuestions.ts";
import { postingAddress, recordPlan } from "../lib/recordApplication.ts";
import { applicationPage, reviewRows } from "../extension/assist.mjs";
import { protectedPage, target } from "../extension/review.mjs";

const url =
  "https://atoz.amazon.work/en-us/jobs/applications/123/apply?applicationTrackingId=private";
const job = "https://atoz.amazon.work/en-us/jobs/job/123";
const at = "2026-12-19T00:00:00Z";
test("recording from the panel removes tracking parameters and preserves later stages", () => {
  assert.equal(postingAddress(url), job);
  assert.throws(() =>
    postingAddress(
      "https://atoz.amazon.work.example.com/en-us/jobs/applications/123/apply",
    ),
  );
  const record = (rows) => recordPlan(rows, "Amazon", "Engineer", job, at);
  const first = record([]);
  assert.equal(first.mode, "insert");
  assert.equal(
    record([]).changes.external_job_id,
    first.changes.external_job_id,
  );
  const prior = {
    job_url: url,
    company: "Amazon",
    role: "Engineer",
    status: "Ready",
    stage_history: [{ stage: "Saved", at }],
  };
  assert.equal(record([prior]).changes.stage_history.length, 2);
  assert.equal(
    record([{ ...prior, job_url: "", status: "Interview" }]).status,
    "Interview",
  );
  assert.equal(record([{ ...prior, status: "Rejected" }]).mode, "existing");
  assert.throws(() => record([prior, prior]));
});
test("daily questions are experience prompts only, with live matches required at review", () => {
  const fields = [
    "Describe an engineering project.",
    "Tell us your salary expectations",
    "Why do you need visa sponsorship?",
    "What is your gender?",
    "Years of experience?",
  ].map((question, i) => ({ id: String(i), question, answer: "" }));
  fields[4].choices = ["1", "2"];
  const selected = dailyQuestions(fields);
  assert.deepEqual(
    selected.map((f) => f.id),
    ["0"],
  );
  const cached = [
    {
      id: selected[0].id,
      question: selected[0].question,
      answer: "Reviewed project",
    },
  ];
  assert.deepEqual(currentDrafts(cached, selected), cached);
  assert.deepEqual(
    currentDrafts(cached, [{ ...selected[0], question: "Changed question" }]),
    [],
  );
  assert.deepEqual(
    currentDrafts(cached, [{ ...selected[0], choices: ["Yes", "No"] }]),
    [],
  );
});
test("launcher binds panel to its tab and ignores child frames and unrelated sites", async () => {
  const code = (await readFile("extension/worker.js", "utf8")).replace(
    /^import [^;]*;/gm,
    "",
  );
  const opened = [],
    configured = [];
  let message;
  const chrome = {
    runtime: {
      id: "ext",
      onMessage: {
        addListener(fn) {
          message = fn;
        },
      },
    },
    action: { onClicked: { addListener() {} } },
    sidePanel: {
      setOptions: async (o) => configured.push(o),
      open: async (o) => opened.push(o.tabId),
    },
  };
  runInNewContext(code, { chrome, URL, target });
  const sender = {
    id: "ext",
    frameId: 0,
    tab: { url, id: 8 },
    url,
    origin: new URL(url).origin,
  };
  const invoke = (s, cb = () => {}) => message({ type: "open-panel" }, s, cb);
  assert.equal(invoke({ ...sender, frameId: 1 }), undefined);
  assert.equal(invoke({ ...sender, origin: "https://example.org" }), undefined);
  assert.equal(await new Promise((resolve) => invoke(sender, resolve)), true);
  assert.deepEqual(opened, [8]);
  assert.ok(configured[0].path.includes("tab=8"));
  assert.ok(!configured[0].path.includes("private"));
});
test("panel reviews drafts before filling, refreshes a changed step and records only on request", async () => {
  const code = (await readFile("extension/popup.js", "utf8")).replace(
    /^import .*$/gm,
    "",
  );
  const fields = [
    { index: 1, label: "Describe your project", type: "textarea", choices: [] },
    { index: 2, label: "First name", type: "text", choices: [] },
  ];
  const page = {
    amazon: true,
    url,
    role: "Engineer",
    title: "Amazon A to Z",
    heading: "Education",
    structure: "education",
    text: "Education",
    labels: fields,
    filled: 3,
  };
  const nodes = [],
    node = (tag) => {
      const el = {
        tag,
        dataset: {},
        append() {},
        setAttribute() {},
        replaceChildren() {}, remove() {},
        addEventListener() {},
      };
      nodes.push(el);
      return el;
    };
  const ids = Object.fromEntries(
    [
      "status",
      "file",
      "site",
      "step",
      "role",
      "track",
      "jd",
      "jd-text",
      "jd-refresh",
      "company",
      "title",
      "record",
      "summary",
      "filled", "ready", "saved-only",
      "drafted",
      "remaining",
      "apply",
      "questions",
      "ask",
      "manual-q",
      "manual-choices",
      "manual-a",
      "manual-out",
      "ask-btn",
      "manual-copy",
      "manual-save",
      "refresh",
    ].map((id) => [id, node(id)]),
  );
  const actions = [],
    writes = [];
  let reload = 0,
    check;
  const chrome = {
    tabs: {
      get: async (id) => ({ id, url }),
      query: async () => [
        { url: "https://tools.ethanbonsall.com/career", id: 9 },
      ],
      sendMessage: async (id, { payload }) => {
        if (payload.action) actions.push(payload.action);
        if (payload.action === "resume")
          return { name: "Amazon_Engineer.pdf", pdf: btoa("%PDF-test"), source: "Daily match" };
        if (payload.action === "draft")
          return {
            answers: [{ question: fields[0].label, id: "1", answer: "Draft" }],
          };
        if (payload.action === "applied")
          return { recorded: "Applied", created: true };
        return { owner: "me", blocks: [], fields: [["First name","Avery"]] };
      },
    },
    scripting: {
      executeScript: async ({ args }) => {
        if (args?.[0] === "watch")
          return [{documentId:"d",result:[url,"Education","new-fields"]}];
        if (args?.[0] === "check") return [{documentId:"d",result:page}];
        if (args?.[0]) writes.push(args[0]);
        return [
          {
            documentId: "d",
            result: !args
              ? [url, "Work eligibility"]
              : args[0]
                ? { count: 1, filledIndexes: [args[0].matches[0].index] }
                : page,
          },
        ];
      },
    },
  };
  await runInNewContext(code, {
    chrome,
    URL,
    URLSearchParams, Blob, atob,
    applicationPage,
    reviewRows,
    protectedPage,
    location: {
      search: new URLSearchParams({
        tab: "8",
        origin: new URL(url).origin,
        path: new URL(url).pathname,
      }).toString(),
      reload() {
        reload++;
      },
    },
    document: { getElementById: (id) => ids[id], createElement: node },
    setInterval: (fn) => {
      check = fn;
    },
    clearInterval() {},
  });
  assert.deepEqual(actions, ["resume", "draft"]);
  const pdf = nodes.find(el => el.download === "Amazon_Engineer.pdf");
  assert.ok(pdf.href.startsWith("blob:"));
  assert.equal(await (await fetch(pdf.href)).text(), "%PDF-test");
  URL.revokeObjectURL(pdf.href);
  assert.ok(!nodes.some(el => el.textContent === "Attach résumé"));
  assert.equal(writes.length, 0);
  assert.equal(ids.drafted.textContent, "1");
  nodes.find((el) => el.tag === "textarea" && !el.readOnly).value = "Edited";
  await ids.apply.onclick();
  assert.equal(writes[0].matches[0].value, "Edited");
  assert.equal(ids.filled.textContent, "4");
  assert.equal(ids.ready.textContent, "1");
  assert.equal(ids.apply.hidden, false);
  assert.equal(ids.drafted.textContent, "0");
  await ids["saved-only"].onclick();
  assert.equal(writes[1].matches.length,1);
  assert.equal(writes[1].matches[0].value,"Avery");
  assert.equal(ids.filled.textContent, "5");
  assert.equal(ids.ready.textContent, "0");
  assert.equal(ids.apply.hidden, true);
  assert.deepEqual(actions, ["resume", "draft"]);
  await ids.record.onclick();
  assert.deepEqual(actions, ["resume", "draft", "applied"]);
  await check();
  assert.equal(reload, 0);
  await check();
  assert.equal(reload, 1);
});
test("daily screening prepares allowed drafts and never loses a résumé when Gemini fails", async () => {
  const ts = (await import("typescript")).default;
  const code = ts.transpileModule(
    await readFile("lib/dailyResumes.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const exports = {},
    calls = [];
  const api = {
    resumeKey: () => "test",
    normalizeProfile: (p) => p,
    employerGuard: () => (j) => j.company === "Blocked",
    qualificationGap: (await import("../lib/entryRules.mjs")).qualificationGap,
    isDefenseJob: (await import("../lib/defenseFilter.mjs")).isDefenseJob,
    queueExpiry: (await import("../lib/dailyDiscovery.ts")).queueExpiry,
    eligiblePay: (await import("../lib/dailyDiscovery.ts")).eligiblePay,
    jobText: async () => "An engineering role. ".repeat(20),
    publicJobPrompt: () => {
      throw Error("simulate no keyword service");
    },
    boardEndpoint: () => true,
    readForm: async () => [
      {
        id: "q1",
        question: "Describe your experience building apps.",
        answer: "",
      },
    ],
    dailyQuestions,
    postingAddress,
    draftAnswers: async (
      _u,
      _jwt,
      _p,
      company,
      _role,
      _description,
      questions,
    ) => {
      calls.push(company);
      if (company === "Offline") throw Error("No model");
      return { answers: [{ ...questions[0], answer: "Sample answer" }] };
    },
    buildTailoredResume: (job) => ({ targetCompany: job.company }),
    onePage: async (_p, draft) => {
      assert.equal(draft.screeningDrafts, undefined);
      return { draft, pdf: Buffer.from("%PDF-demo") };
    },
  };
  runInNewContext(code, { exports, require: () => api, Buffer });
  const jobs = ["Example", "Offline", "Blocked"].map((company, i) => ({
    company,
    externalId: String(i),
    role: "Developer",
    postedAt: new Date().toISOString(),
    fitMethod: "gemini",
    fitScore: 80,
    url: "https://job-boards.greenhouse.io/example/jobs/" + i,
  }));
  const result = await exports.dailyResumes({
    jobs,
    profile: { user_id: "me", targeting: { excludedCompanies: [] } },
    employerBlocks: ["Blocked"],
  });
  assert.deepEqual(calls, ["Example", "Offline"]);
  assert.equal(result.drafts.length, 2);
  assert.equal(
    result.drafts[0].snapshot.screeningDrafts[0].answer,
    "Sample answer",
  );
  assert.equal(result.drafts[1].snapshot.screeningDrafts, undefined);
});
