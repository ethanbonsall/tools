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
    normalizeProfile: (p) => p,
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
