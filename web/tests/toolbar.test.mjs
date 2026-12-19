import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { applicationPage, reviewRows } from "../extension/assist.mjs";
function amazon(heading = "Resume") {
  const file = {
    type: "file",
    name: "",
    id: "",
    files: [],
    accept: ".pdf,.doc,.docx,.rtf,.odt,.txt",
    getAttribute: () => null,
    closest: (s) => s === '[data-test-component="StencilReactFileUpload"]',
    dispatchEvent: (e) => events.push(e.type),
  };
  const events = [];
  const document = {
    title: "Amazon A to Z",
    body: { innerText: "Upload file" },
    querySelector: (s) =>
      s === "h1"
        ? { innerText: heading }
        : { innerText: "Software Development Engineer, SoC HAL" },
    querySelectorAll: () => [file],
  };
  const context = {
    location: new URL(
      "https://atoz.amazon.work/en-us/jobs/applications/123/apply",
    ),
    document,
    DataTransfer: class {
      files = [];
      items = { add: (f) => this.files.push(f) };
    },
    Event,
    File,
    atob,
    setTimeout: (fn) => fn(),
  };
  const run = runInNewContext("(" + applicationPage.toString() + ")", context);
  return { events, file, document, run };
}
test("A to Z file-only step recognizes an unnamed hidden Stencil input and waits for review", async () => {
  const { run, events, file, document } = amazon();
  const page = await run();
  assert.ok(page.hasResume);
  assert.equal(page.labels.length, 0);
  assert.equal(page.role, "Software Development Engineer, SoC HAL");
  assert.equal(file.files.length, 0);
  const pdf = { name: "Sample_Amazon_Resume.pdf", pdf: btoa("%PDF-test") };
  document.body.innerText = pdf.name;
  assert.ok((await run({ ...page, file: pdf })).shown);
  assert.equal(file.files[0].name, pdf.name);
  assert.deepEqual(events, ["input", "change"]);
  assert.equal((await run()).hasResume, false);
  await assert.rejects(run({ ...page, file: pdf }));
});
test("never treats identity, transcript or ambiguous upload steps as résumés", async () => {
  for (const heading of [
    "Identity verification",
    "Transcript",
    "Cover letter",
  ]) {
    const { run } = amazon(heading);
    assert.equal((await run()).hasResume, false);
  }
  const { run, document, file } = amazon();
  document.querySelectorAll = () => [file, file];
  assert.equal((await run()).hasResume, false);
});
test("only drafts for the correct question appear, with saved answers first", () => {
  const fields = ["Email address", "Why this team?", "Experience?"].map(
    (label, index) => ({ label, index }),
  );
  fields[2].choices = ["Yes", "No"];
  const rows = reviewRows(
    fields,
    [["Email", "saved@example.org"]],
    [
      { question: "Email address", id: "0", answer: "wrong" },
      { question: "Why this team?", id: "1", answer: "Draft" },
      { question: "Experience?", id: "2", answer: "Maybe" },
    ],
  );
  assert.deepEqual(
    rows.map((r) => r.source),
    ["Saved", "Gemini", "Needs answer"],
  );
  assert.equal(rows[0].value, "saved@example.org");
  assert.equal(rows[2].value, "");
});
test("assist saves only selected edits for the signed-in owner, guarded by the profile version", async () => {
  const ts = (await import("typescript")).default;
  const source = await readFile("pages/api/career/assist.ts", "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {},
    writes = [];
  const api = {
    requireApiSession: async () => ({ id: "me" }),
    ...(await import("../lib/career.ts")),
    ...(await import("../lib/screening.ts")),
    ...(await import("../lib/reviewFields.ts")),
    employerGuard: () => () => false,
    filterAnswerableQuestions: (q) => q,
    validateAiAnswers: (q) => q,
    draftAnswers: async (user, jwt, p) => ({ answers: [p.summary] }),
    buildTailoredResume: (job) => job,
    onePage: async (p, s) => ({ pdf: Buffer.from("%PDF-" + s.role) }),
  };
  const fetch = async (url, init) => {
    assert.equal(url.searchParams.get("user_id"), "eq.me");
    if (init.method === "PATCH") {
      assert.equal(url.searchParams.get("updated_at"), "eq.v1");
      writes.push(JSON.parse(init.body));
      return { ok: true, json: async () => [{ updated_at: "v2" }] };
    }
    return {
      ok: true,
      json: async () =>
        url.pathname.endsWith("career_discovery")
          ? [{ employer_blocks: [] }]
          : url.pathname.endsWith("career_daily_resumes")
            ? []
            : [
                {
                  full_name: "Test",
                  summary: "Grounded",
                  updated_at: "v1",
                  targeting: { excludedCompanies: [] },
                  links: [
                    { label: "Website", url: "https://example.org" },
                    { label: "Network", url: "https://linkedin.com/in/test" },
                  ],
                  skills: [{ category: "Coding", items: ["SQL", "Java"] }],
                  education: [{ school: "Example", gradDate: "May 2027" }],
                  qa_defaults: [{ question: "Prior", answer: "Kept" }],
                },
              ],
    };
  };
  runInNewContext(js, {
    exports,
    require: () => api,
    crypto,
    Buffer,
    URL,
    fetch,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://example.org" } },
  });
  const call = async (body) =>
    exports.default(
      {
        cookies: {},
        body: { company: "Amazon", role: "Engineer", owner: "me", ...body },
      },
      { json: (o) => o, status: (n) => ({ end: () => n }) },
    );
  const bank = await call({});
  const mapped = reviewRows(
    [
      "Website link",
      "LinkedIn Link",
      "Skills",
      "Expected graduation date",
      "Prior",
    ].map((label, index) => ({ label, index })),
    bank.fields,
  );
  assert.deepEqual(
    mapped.map((row) => row.value),
    [
      "https://example.org",
      "https://linkedin.com/in/test",
      "SQL, Java",
      "May 2027",
      "Kept",
    ],
  );
  const questions = [{ question: "Why this role?", answer: "Reviewed" }];
  assert.equal(
    (await call({ action: "draft", questions })).answers[0],
    "Grounded",
  );
  assert.equal((await call({ action: "resume" })).pdf, btoa("%PDF-Engineer"));
  assert.equal(await call({ action: "save", questions, version: "v0" }), 409);
  assert.equal(
    await call({ action: "save", questions, version: "v1", owner: "other" }),
    403,
  );
  assert.equal(writes.length, 0);
  assert.equal(
    (await call({ action: "save", questions, version: "v1" })).version,
    "v2",
  );
  assert.deepEqual(
    writes[0].qa_defaults.map((q) => q.answer),
    ["Kept", "Reviewed"],
  );
});

test("saved profile links and disclosures win over drafts, with no guesses", () => {
  const fields = [
    ["Website", "https://example.org"],
    ["LinkedIn", "https://linkedin.com/in/example"],
    ["GitHub", "https://github.com/example"],
    ["Race", "White"],
    ["Are you Hispanic/Latino?", "No"],
  ];
  const labels = [
    "Website link",
    "LinkedIn Link",
    "Please identify your race",
    "Please provide your GitHub profile link (optional)",
    "Previous employer website",
    "Are you Hispanic or Latino?",
  ].map((label, index) => ({ label, index }));
  const rows = reviewRows(labels, fields, [
    { id: "2", question: labels[2].label, answer: "Other" },
  ]);
  assert.deepEqual(
    rows.map((r) => r.value),
    [fields[0][1], fields[1][1], "White", fields[2][1], "", "No"],
  );
  assert.equal(rows[2].source, "Saved");
  assert.equal(
    reviewRows(
      [labels[2]],
      [],
      [{ id: "2", question: labels[2].label, answer: "Other" }],
    )[0].value,
    "",
  );
  const combined = {
    ...labels[2],
    choices: ["White (Not Hispanic or Latino)"],
  };
  assert.equal(reviewRows([combined], fields.slice(0, -1))[0].value, "");
  assert.equal(reviewRows([combined], fields)[0].value, combined.choices[0]);
});

test("Rippling picks only an approved exact option from its linked listbox and preserves populated links", async () => {
  const attrs = {
    role: "combobox",
    "aria-labelledby": "race-label",
    "aria-label": "Select...",
    "aria-expanded": "false",
  };
  let clicks = 0;
  const combo = {
    type: "text",
    isConnected: true,
    value: "",
    getAttribute: (k) => attrs[k],
    getClientRects: () => [{}],
    closest: () => null,
    focus() {},
    click() {
      attrs["aria-expanded"] = "true";
      attrs["aria-controls"] = "list";
    },
    dispatchEvent() {
      attrs["aria-expanded"] = "false";
    },
  };
  const option = {
    innerText: "White",
    getClientRects: () => [{}],
    getAttribute: () => null,
    click() {
      clicks++;
      attrs["aria-expanded"] = "false";
      attrs["aria-label"] = "White";
    },
  };
  const list = {
    getAttribute: () => "listbox",
    querySelector: () => null,
    querySelectorAll: () => [option],
  };
  class Link {
    constructor(id) {
      this.id = id;
      this.isConnected = true;
      this.type = "text";
      this.content = "";
    }
    get value() {
      return this.content;
    }
    set value(v) {
      this.content = v;
    }
    getAttribute(k) {
      return k === "aria-labelledby" ? this.id : null;
    }
    closest() {
      return null;
    }
    getClientRects() {
      return [{}];
    }
    dispatchEvent() {}
  }
  const website = new Link("site"),
    linkedin = new Link("profile");
  const ids = {
    "race-label": { innerText: "Please identify your race" },
    site: { innerText: "Website link" },
    profile: { innerText: "LinkedIn Link" },
    list,
  };
  const document = {
    title: "Apply",
    body: { innerText: "Apply" },
    querySelector: () => null,
    querySelectorAll: () => [combo, website, linkedin],
    getElementById: (k) => ids[k],
  };
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    document,
    location: new URL("https://ats.rippling.com/example"),
    Event,
    KeyboardEvent: Event,
    getComputedStyle: () => ({ visibility: "visible" }),
    setTimeout: (f) => f(),
  });
  const page = await run();
  const matches = reviewRows(page.labels, [
    ["Race", "White"],
    ["Website", "https://example.org"],
    ["LinkedIn", "https://linkedin.com/in/example"],
  ]);
  assert.equal(clicks, 0);
  assert.equal(
    (await run({ ...page, matches: [{ ...matches[0], value: "Wh" }] })).count,
    0,
  );
  assert.equal((await run({ ...page, matches })).count, 3);
  assert.equal(clicks, 1);
  assert.equal(website.value, "https://example.org");
  assert.equal(linkedin.value, "https://linkedin.com/in/example");
  assert.equal((await run()).labels.length, 0);
});
