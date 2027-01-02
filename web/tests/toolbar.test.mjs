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
    widgetGroup: (await import("../lib/rateLimit.mjs")).widgetGroup,
    allowRequest: (await import("../lib/rateLimit.mjs")).makeGuard(() => null),
    requireApiSession: async () => ({ id: "me" }),
    ...(await import("../lib/career.ts")),
    ...(await import("../lib/screening.ts")),
    ...(await import("../lib/reviewFields.ts")),
    employerGuard: () => () => false,
    filterAnswerableQuestions: (q) => q,
    validateAiAnswers: (q) => q,
    draftAnswers: async (user, jwt, p) => ({ answers: [p.summary] }),
    generateCoverLetter: async () => ({
      name: "Test_Amazon_Cover_Letter.pdf",
      pdf: btoa("%PDF-cover"),
      source: "Tailored",
    }),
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
                  education: [
                    {
                      school: "Example",
                      gradDate: "May 2027",
                      field: "Computer Science and Data Science",
                    },
                  ],
                  experiences: [
                    { company: "Early", endDate: "2026-01" },
                    {
                      company: "Later",
                      endDate: "2026-12",
                      supervisor: "Example",
                    },
                    {
                      company: "Current",
                      current: true,
                      location: "Durham, NC",
                    },
                    { company: "Club", kind: "leadership", current: true },
                  ],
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
    AbortSignal,
    fetch,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://example.org" } },
  });
  const call = async (body) =>
    exports.default(
      {
        cookies: {},
        headers: {},
        body: { company: "Amazon", role: "Engineer", owner: "me", ...body },
      },
      { json: (o) => o, status: (n) => ({ end: () => n }) },
    );
  const bank = await call({});
  assert.equal(
    bank.work.map((e) => e.company).join(","),
    "Current,Later,Early",
  );
  assert.equal(bank.work[1].supervisor, "Example");
  assert.equal(bank.work[0].end, "");
  assert.equal(bank.work[0].city, "Durham");
  assert.equal(
    reviewRows([{ label: "Major/Discipline", index: 1 }], bank.fields)[0].value,
    "Computer Science and Data Science",
  );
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

test("Greenhouse React Select scans options without clicking, closes with Escape, and matches normalized Gemini drafts", async () => {
  const attrs = {
    role: "combobox",
    "aria-labelledby": "work-auth-label",
    "aria-expanded": "false",
  };
  let optionClicks = 0;
  let closed = 0;
  const dispatched = [];
  let selectedText = "";
  const optionNodes = [
    "Yes, I’m authorized to work",
    "No,  I need sponsorship ",
  ].map((text) => ({
    innerText: text,
    getClientRects: () => [{}],
    getAttribute: () => null,
    click() {
      optionClicks++;
      selectedText = text.replace(/\s+/g, " ").trim();
      attrs["aria-expanded"] = "false";
    },
  }));
  const list = {
    getAttribute: () => "listbox",
    querySelector: () => null,
    querySelectorAll: (s) => (s === '[role="option"]' ? optionNodes : []),
  };
  const selectRoot = {
    getAttribute: () => null,
    querySelector: (s) =>
      s === ".select__single-value" && selectedText
        ? { innerText: selectedText }
        : null,
    querySelectorAll: () => [],
  };
  const combo = {
    type: "text",
    isConnected: true,
    value: "",
    getAttribute: (k) => attrs[k],
    getClientRects: () => [{}],
    closest: (s) =>
      s === ".select__control" ? {} : s === ".select" ? selectRoot : null,
    focus() {},
    click() {},
    dispatchEvent(e) {
      dispatched.push(e.type);
      if (e.type === "mousedown") {
        attrs["aria-expanded"] = "true";
        attrs["aria-controls"] = "rs-listbox";
      }
      if (e.type === "keydown" && e.key === "Escape") {
        closed++;
        attrs["aria-expanded"] = "false";
      }
    },
  };
  const document = {
    title: "Apply",
    body: { innerText: "Apply" },
    querySelector: () => null,
    querySelectorAll: () => [combo],
    getElementById: (k) =>
      k === "work-auth-label"
        ? { innerText: "Are you authorized to work?" }
        : k === "rs-listbox"
          ? list
          : null,
  };
  class FakeEvent {
    constructor(type, init = {}) {
      this.type = type;
      Object.assign(this, init);
    }
  }
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    document,
    location: new URL("https://job-boards.greenhouse.io/example/jobs/1"),
    window: {},
    Event: FakeEvent,
    MouseEvent: FakeEvent,
    KeyboardEvent: FakeEvent,
    getComputedStyle: () => ({ visibility: "visible" }),
    setTimeout: (f) => f(),
  });
  const page = await run();
  assert.equal(page.labels.length, 1);
  assert.equal(page.labels[0].type, "combobox");
  assert.deepEqual(
    [...page.labels[0].choices],
    ["Yes, I’m authorized to work", "No, I need sponsorship"],
  );
  assert.equal(optionClicks, 0);
  assert.equal(closed, 1);
  assert.equal(attrs["aria-expanded"], "false");
  assert.ok(dispatched.includes("mousedown"));

  const rows = reviewRows(
    page.labels,
    [],
    [
      {
        id: String(page.labels[0].index),
        question: page.labels[0].label,
        answer: "Yes, I'm authorized to work",
      },
    ],
  );
  assert.equal(rows[0].source, "Gemini");
  assert.equal(rows[0].value, "Yes, I’m authorized to work");

  const filled = await run({ ...page, matches: rows });
  assert.equal(filled.count, 1);
  assert.equal(optionClicks, 1);
  assert.equal((await run()).labels.length, 0);
});

test("Rippling custom questions read sibling labels, Search comboboxes, portal listboxes, and ARIA radiogroups while skipping SMS consent", async () => {
  const makeField = (el, question) => {
    const wrap = {
      previousElementSibling: { innerText: question },
      parentElement: null,
      contains: () => false,
    };
    el.closest = (s) => (s === '[data-testid="field"]' ? wrap : null);
  };

  // 1. Salary input with random name and sibling question text
  const salary = {
    type: "text",
    name: "p7fo5JcBhr",
    id: "field-59",
    value: "",
    isConnected: true,
    getAttribute: () => null,
    getClientRects: () => [{}],
    dispatchEvent() {},
  };
  makeField(salary, "What are your salary expectations?");

  // 2. Pronouns searchable combobox with aria-label="Search"
  const pronounsAttrs = {
    role: "combobox",
    "aria-labelledby": "field-24-label",
    "aria-label": "Search",
    "aria-haspopup": "listbox",
    "aria-expanded": "false",
  };
  const pronouns = {
    type: "text",
    id: "field-24",
    value: "",
    isConnected: true,
    getAttribute: (k) => pronounsAttrs[k],
    getClientRects: () => [{}],
    closest: () => null,
    focus() {},
    click() {
      pronounsAttrs["aria-expanded"] = "true";
      openList = pronounList;
    },
    dispatchEvent(e) {
      if (e.key === "Escape") {
        pronounsAttrs["aria-expanded"] = "false";
        openList = null;
      }
    },
  };
  const pronounList = {
    getAttribute: () => "listbox",
    getClientRects: () => [{}],
    querySelector: () => null,
    querySelectorAll: () =>
      ["He/Him", "She/Her", "They/Them"].map((t) => ({
        innerText: t,
        getClientRects: () => [{}],
        getAttribute: () => null,
        click() {},
      })),
  };

  // 3. Work auth combobox with aria-label="Select", no aria-labelledby, and portal listbox without aria-controls
  const authAttrs = {
    role: "combobox",
    "aria-label": "Select",
    "aria-haspopup": "listbox",
    "aria-expanded": "false",
  };
  let authText = "Select";
  let openList = null;
  const authOptions = ["Yes", "No"].map((t) => ({
    innerText: t,
    getClientRects: () => [{}],
    getAttribute: () => null,
    click() {
      authText = t;
      authAttrs["aria-expanded"] = "false";
      openList = null;
    },
  }));
  const authList = {
    getAttribute: () => "listbox",
    getClientRects: () => [{}],
    querySelector: () => null,
    querySelectorAll: () => authOptions,
  };
  const auth = {
    id: "field-63",
    isConnected: true,
    value: "",
    get innerText() {
      return authText;
    },
    getAttribute: (k) => authAttrs[k],
    getClientRects: () => [{}],
    focus() {},
    click() {
      authAttrs["aria-expanded"] = "true";
      openList = authList;
    },
    dispatchEvent(e) {
      if (e.key === "Escape") {
        authAttrs["aria-expanded"] = "false";
        openList = null;
      }
    },
  };
  makeField(auth, "Are you legally authorized to work in the United States?");

  // 4. Custom ARIA radiogroup for NYC relocation
  let nycSelected = -1;
  const nycLabels = [
    "Yes, I'm based in the NYC area",
    "No, but I'm open to relocating to NYC",
    "No, and I'm not open to relocating",
  ];
  const nycRadios = nycLabels.map((text, idx) => ({
    isConnected: true,
    getAttribute: (k) =>
      k === "aria-checked"
        ? String(nycSelected === idx)
        : k === "aria-labelledby"
          ? `nyc-${idx}`
          : k === "data-value"
            ? text
            : null,
    click() {
      nycSelected = idx;
    },
  }));
  const nycGroup = {
    id: "field-69",
    isConnected: true,
    getAttribute: (k) => (k === "role" ? "radiogroup" : null),
    getClientRects: () => [{}],
    querySelectorAll: (s) => (s === '[role="radio"]' ? nycRadios : []),
  };
  makeField(nycGroup, "Are you currently based in the New York City area?");

  // 5. SMS consent radiogroup should be skipped
  const smsRadios = [
    "Yes - I consent to receiving text messages",
    "No - I do not consent to receiving text messages",
  ].map((text) => ({
    isConnected: true,
    getAttribute: (k) =>
      k === "aria-checked" ? "false" : k === "data-value" ? text : null,
    innerText: text,
    click() {},
  }));
  const smsGroup = {
    id: "field-107",
    isConnected: true,
    getAttribute: (k) => (k === "role" ? "radiogroup" : null),
    getClientRects: () => [{}],
    querySelectorAll: (s) => (s === '[role="radio"]' ? smsRadios : []),
  };
  makeField(
    smsGroup,
    "Check Yes or No to indicate your agreement to receive text message updates.",
  );

  const ids = {
    "field-24-label": { innerText: "Pronouns" },
    "nyc-0": { innerText: nycLabels[0] },
    "nyc-1": { innerText: nycLabels[1] },
    "nyc-2": { innerText: nycLabels[2] },
  };
  const document = {
    title: "Application",
    body: { innerText: "Application" },
    querySelector: () => null,
    querySelectorAll: (s) =>
      s === '[role="listbox"]'
        ? openList
          ? [openList]
          : []
        : [salary, pronouns, auth, nycGroup, smsGroup],
    getElementById: (k) => ids[k] || null,
  };
  class FakeEvent {
    constructor(type, init = {}) {
      this.type = type;
      Object.assign(this, init);
    }
  }
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    document,
    location: new URL(
      "https://ats.rippling.com/careers-at-disco/jobs/d4636dcb-0baf-47dc-8715-082616b3a288/apply?utm_source=Simplify&jobBoardSlug=careers-at-disco",
    ),
    Event: FakeEvent,
    KeyboardEvent: FakeEvent,
    getComputedStyle: () => ({ visibility: "visible" }),
    setTimeout: (f) => f(),
  });

  const page = await run();
  assert.deepEqual(
    Array.from(page.labels, (l) => [l.label, l.type]),
    [
      ["What are your salary expectations?", "text"],
      ["Pronouns", "combobox"],
      ["Are you legally authorized to work in the United States?", "combobox"],
      ["Are you currently based in the New York City area?", "radiogroup"],
    ],
  );
  assert.deepEqual(
    [...page.labels[1].choices],
    ["He/Him", "She/Her", "They/Them"],
  );
  assert.deepEqual([...page.labels[2].choices], ["Yes", "No"]);
  assert.deepEqual([...page.labels[3].choices], nycLabels);

  // Fill work auth combobox + NYC radiogroup
  const filled = await run({
    ...page,
    matches: [
      { ...page.labels[2], value: "Yes" },
      { ...page.labels[3], value: nycLabels[1] },
    ],
  });
  assert.equal(filled.count, 2);
  assert.equal(authText, "Yes");
  assert.equal(nycSelected, 1);
});

test("Rippling résumé and cover letter inputs are detected via label aria-labelledby and data-testid, and description absence is reported", async () => {
  const makeUpload = (testid, labelTestid, labelledBy, accept) => {
    const events = [];
    const labelEl = {
      innerText: "Drop or select (.doc / .docx / .pdf)",
      getAttribute: (k) =>
        k === "aria-labelledby"
          ? labelledBy
          : k === "data-testid"
            ? labelTestid
            : null,
    };
    const input = {
      type: "file",
      name: "",
      id: "",
      accept,
      files: [],
      labels: [labelEl],
      getAttribute: (k) => (k === "data-testid" ? testid : null),
      closest: (s) => (s === "label" ? labelEl : null),
      dispatchEvent: (e) => events.push(e.type),
    };
    return { input, events };
  };
  const res = makeUpload(
    "input-resume",
    "resume",
    "file-input-10 field-8-label",
    ".doc,.docx,.pdf",
  );
  const cov = makeUpload(
    "input-cover_letter",
    "cover_letter",
    "file-input-57 field-55-label",
    ".doc,.docx,.pdf",
  );
  const ids = {
    "file-input-10": { innerText: "Total 0 file selected" },
    "field-8-label": { innerText: "Résumé" },
    "file-input-57": { innerText: "Total 0 file selected" },
    "field-55-label": { innerText: "Cover letter" },
  };
  const document = {
    title: "Application: Junior AI Product Engineer",
    body: { innerText: "Application" },
    querySelector: () => null,
    querySelectorAll: () => [res.input, cov.input],
    getElementById: (k) => ids[k] || null,
  };
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    document,
    location: new URL(
      "https://ats.rippling.com/careers-at-disco/jobs/d4636dcb-0baf-47dc-8715-082616b3a288/apply?utm_source=Simplify&jobBoardSlug=careers-at-disco",
    ),
    DataTransfer: class {
      files = [];
      items = { add: (f) => this.files.push(f) };
    },
    Event,
    File,
    atob,
    setTimeout: (f) => f(),
  });

  const page = await run();
  assert.equal(page.company, "disco");
  assert.equal(page.role, "Junior AI Product Engineer");
  assert.equal(page.hasResume, true);
  assert.equal(page.hasCoverLetter, true);
  assert.equal(page.hasDescription, false);
  assert.equal(page.description, "");

  const covPdf = {
    target: "cover-letter",
    name: "Ethan_Disco_Cover_Letter.pdf",
    pdf: btoa("%PDF-cover"),
  };
  document.body.innerText = covPdf.name;
  assert.ok((await run({ ...page, file: covPdf })).shown);
  assert.equal(cov.input.files[0].name, covPdf.name);
  assert.equal(res.input.files.length, 0);
  assert.deepEqual(cov.events, ["input", "change"]);
});

test("cover letter prompt omits headers/cliches and strips accidental salutations or signoffs", async () => {
  const { buildCoverLetterPrompt, validateCoverLetter } = await import(
    "../lib/coverLetter.ts"
  );
  const prompt = buildCoverLetterPrompt({
    company: "careers at disco",
    role: "Application: Junior AI Product Engineer",
    description: "Disco builds AI workflows for customer onboarding.",
    profile: {
      full_name: "Ethan Bonsall",
      location: "Raleigh, NC",
      headline: "",
      summary: "",
      education: [],
      experiences: [],
      projects: [],
      skills: [],
    },
  });
  assert.match(prompt, /Target Role: Junior AI Product Engineer/);
  assert.doesNotMatch(prompt, /\nCompany:/);
  assert.match(prompt, /Disco builds AI workflows/);
  const cleaned = validateCoverLetter({
    paragraphs: [
      "Dear Hiring Team,",
      "Your onboarding AI workflow work stands out because I built Homebase to rank job descriptions with Gemini.",
      "At Sheetz I rewrote Python API integrations and automated validation in GitLab CI/CD.",
      "Sincerely, Ethan Bonsall",
    ],
  });
  const close =
    "Thank you for your time. I would welcome a conversation about your reporting tools.";
  assert.deepEqual(validateCoverLetter({ paragraphs: [close] }).paragraphs, [
    close,
  ]);
  assert.equal(validateCoverLetter({ paragraphs: ["x".repeat(2201)] }), null);
  assert.deepEqual(cleaned.paragraphs.length, 2);
  assert.ok(!cleaned.paragraphs.some((p) => /Dear |Sincerely/i.test(p)));
});

test("cover letter accepts a full tailored letter, validates location, and renders full single-page PDF", async () => {
  const {
    validateCoverLetter,
    letterNeedsRevision,
    coverLetterPdf,
    formatCoverLetterText,
  } = await import("../lib/coverLetter.ts");
  const { PDFDocument } = await import("pdf-lib");
  const draft = validateCoverLetter({
    companyLocation: "Manassas, VA",
    paragraphs: [
      "I am writing to apply for the Software Engineer - Data Platforms position at SEACORP. The opportunity to engineer distributed data systems for the Submarine Warfare Federated Tactical Systems (SWFTS) program, where software reliability and performance directly support U.S. Navy fleet operations, is the exact kind of high-impact technical challenge I want to take on. As a Computer Science student at the University of North Carolina at Chapel Hill graduating in May 2027, I bring hands-on experience building data pipelines, backend services, and full-stack applications across internships and research.",
      "My background centers on designing data-intensive software that performs reliably under real-world constraints. During my Data Analytics internship at Marsh McLennan Agency, I independently architected and built an internal data dashboard tool from the ground up, engineering backend query precalculation, lazy loading, and optimistic UI updates to keep complex datasets responsive for stakeholders. Previously, as a Software Engineering Intern in the IT department at Sheetz, I executed enterprise data migrations and backend software tasks, sharpening my troubleshooting skills and experience working within structured engineering lifecycles. Across these roles and my technical work, I have built a strong foundation in Python, SQL, PySpark, Databricks, Delta Live Tables, FastAPI, and relational databases, giving me a running start on developing ingestion pipelines, schemas, and APIs for distributed lakehouse and cloud-native environments.",
      "Beyond internships, I actively build and test complex systems that bridge modern data infrastructure and AI. I am currently developing Homebase, a cross-platform personal productivity application that integrates external APIs, automated Gmail-synced tracking, and AI-driven workflows. In parallel, I have developed a PyTorch generative modeling pipeline for multi-band EEG data, trained computer vision models on UNC's Longleaf GPU cluster, and built verification infrastructure and testbenches using SystemVerilog in an academic research lab. That combination of data engineering, applied AI/ML, and systematic verification aligns closely with SEACORP's emphasis on software testing, distributed services, and emerging AI technologies. I thrive in collaborative, fast-learning environments and am eager to deepen my expertise in Kubernetes, distributed storage, and Navy tactical data platforms alongside SEACORP's engineering team in Manassas. Thank you for your time and consideration. I would welcome the chance to discuss how my data engineering and software development experience can contribute to the SWFTS mission.",
    ],
  });
  const profile = {
    full_name: "Ethan Bonsall",
    email: "ethan@example.com",
    location: "Chapel Hill, NC",
    links: [
      {
        id: "1",
        label: "LinkedIn",
        url: "https://linkedin.com/in/ethanbonsall",
      },
    ],
    experiences: [{ company: "Marsh McLennan Agency" }],
    projects: [{ name: "Homebase" }],
  };
  assert.equal(draft.companyLocation, "Manassas, VA");
  assert.equal(letterNeedsRevision(draft, profile), false);
  assert.equal(
    validateCoverLetter({
      companyLocation: "Remote",
      paragraphs: ["Sample paragraph."],
    }).companyLocation,
    undefined,
  );
  const text = formatCoverLetterText(profile, draft, {
    company: "SEACORP",
    date: new Date("2026-12-28T12:00:00Z"),
  });
  assert.match(text, /Dear Hiring Manager,/);
  assert.match(text, /Sincerely,/);
  assert.match(text, /Manassas, VA/);
  const { pdf } = await coverLetterPdf(
    profile,
    "Software Engineer - Data Platforms",
    draft,
    { company: "SEACORP", date: new Date("2026-12-28T12:00:00Z") },
  );
  const doc = await PDFDocument.load(pdf);
  assert.equal(doc.getPageCount(), 1);
});

test("saved listing is scoped to the account and posting across application steps", async () => {
  const { listingRecord, sameListing } = await import(
    "../extension/listing.mjs"
  );
  const url = "https://ats.rippling.com/careers-at-disco/jobs/abc123";
  const saved = listingRecord({
    url,
    owner: "me",
    role: "Engineer",
    company: "Disco",
    description: "Full listing",
    fields: ["secret"],
    pdf: "private",
  });
  assert.equal(saved.fields, undefined);
  assert.equal(saved.pdf, undefined);
  assert.equal(sameListing(saved, url + "/apply?utm_source=site", "me"), true);
  assert.equal(sameListing(saved, url + "/apply", "other"), false);
  assert.equal(sameListing(saved, url + "4", "me"), false);
  assert.equal(
    sameListing(
      saved,
      url.replace("rippling.com", "rippling.com.example.org"),
      "me",
    ),
    false,
  );
  assert.equal(sameListing({ ...saved, expires: 0 }, url, "me"), false);
  assert.equal(
    sameListing(
      { ...saved, url: "https://atoz.amazon.work/en-us/jobs/job/123" },
      "https://atoz.amazon.work/en-us/jobs/applications/123/apply",
      "me",
    ),
    true,
  );
  assert.equal(
    sameListing({ ...saved, url: url + "?jobId=1" }, url + "?jobId=2", "me"),
    false,
  );
});

test("nearby prompts and radio headings take precedence over placeholders, IDs and options", async () => {
  const make = (type, name, label) => ({
    type,
    name,
    value: "",
    labels: label ? [{ innerText: label }] : [],
    getAttribute: () => null,
    closest: () => null,
    getClientRects: () => [{}],
  });
  const text = make("textarea", "field_480", "Enter your answer");
  text.previousElementSibling = { innerText: "Why do you want this role? *" };
  text.parentElement = {};
  const radios = [make("radio", "q1", "Yes"), make("radio", "q1", "No")];
  const wrap = {
    querySelectorAll: () => radios,
    querySelector: () => ({ innerText: "Are you available to relocate?" }),
  };
  radios.forEach((r) => (r.parentElement = wrap));
  const document = {
    title: "Job",
    body: { innerText: "Application" },
    querySelector: () => null,
    querySelectorAll: () => [text, ...radios, make("text", "field_480")],
  };
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    document,
    location: new URL("https://example.org/job"),
    getComputedStyle: () => ({ visibility: "visible" }),
  });
  const result = await run();
  assert.deepEqual(
    Array.from(result.labels, (l) => l.label),
    ["Why do you want this role?", "Are you available to relocate?"],
  );
  assert.deepEqual(Array.from(result.labels[1].choices), ["Yes", "No"]);
});

test("generate real single-page PDF with model output and with a quota fallback", async () => {
  const ts = (await import("typescript")).default;
  const { PDFDocument } = await import("pdf-lib");
  const api = {
    ...(await import("../lib/career.ts")),
    ...(await import("../lib/coverLetter.ts")),
    getUserCredential: async () => null,
    ...(await import("../lib/geminiPolicy.mjs")),
    resolveResumeAi: () => ({ model: "test", apiKey: "test" }),
  };
  const exports = {};
  let ok = true;
  let calls = 0;
  const js = ts.transpileModule(
    await readFile("lib/coverLetterServer.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  runInNewContext(js, {
    exports,
    require: () => api,
    Buffer,
    AbortSignal,
    fetch: async () => ({
      ok,
      status: 429,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: "ignore" },
                {
                  text: JSON.stringify({
                    paragraphs:
                      ++calls === 1
                        ? [
                            "Contributing to the platform offers an exciting opportunity to build reliable software systems.",
                            "Furthermore, my work demonstrates my capability to handle services effectively.",
                          ]
                        : [
                            "On the Demo project, I built a dashboard to track projects. I wanted people to be able to see what needed their attention as soon as they opened the page.",
                            "The dashboard work is what drew me to Acme. I’d like to talk about how your team decides what information to put on the first screen and what to leave in the details of each project. That decision shapes how quickly someone can find the next task.",
                          ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    }),
  });
  for (ok of [true, false]) {
    const file = await exports.generateCoverLetter(
      { id: "owner" },
      undefined,
      {
        full_name: "Example",
        projects: [
          { name: "Demo", bullets: ["Built a dashboard to track projects."] },
        ],
      },
      "Acme",
      "Engineer",
      "Build a dashboard.",
    );
    assert.match(file.source, ok ? /Gemini ·/ : /quota/);
    assert.match(file.text, /dashboard/);
    assert.equal(calls, 2);
    assert.doesNotMatch(file.text, /exciting opportunity/);
    const doc = await PDFDocument.load(Buffer.from(file.pdf, "base64"));
    assert.equal(doc.getPageCount(), 1);
  }
});

test("cover letter retries transient 503 responses and falls back to backup model", async () => {
  const ts = (await import("typescript")).default;
  const api = {
    ...(await import("../lib/career.ts")),
    ...(await import("../lib/coverLetter.ts")),
    getUserCredential: async () => null,
    ...(await import("../lib/geminiPolicy.mjs")),
    resolveResumeAi: () => ({ model: "primary-model", apiKey: "test" }),
  };
  const exports = {};
  const urls = [];
  const js = ts.transpileModule(
    await readFile("lib/coverLetterServer.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  runInNewContext(js, {
    exports,
    require: () => api,
    Buffer,
    AbortSignal,
    setTimeout: (fn) => fn(),
    fetch: async (url) => {
      urls.push(String(url));
      if (urls.length <= 2) return { ok: false, status: 503 };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      paragraphs: [
                        "I am writing to apply for the Engineer role at Acme. On the Demo project, I built a dashboard from the ground up to help teams track projects, monitor upcoming deadlines, and surface blockers before they delayed releases.",
                        "That experience directly relates to building reliable analytics workflows for Acme's engineering platform. I enjoy turning messy operational requirements into clean interfaces and dependable backend services. I would welcome the chance to contribute to your team, learn from your engineers, and continue sharpening my systems skills.",
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    },
  });
  const file = await exports.generateCoverLetter(
    { id: "owner" },
    undefined,
    {
      full_name: "Example",
      projects: [
        { name: "Demo", bullets: ["Built a dashboard to track projects."] },
      ],
    },
    "Acme",
    "Engineer",
    "Build a dashboard.",
  );
  assert.match(file.source, /^Gemini ·/);
  assert.equal(urls.length, 3);
  assert.match(urls[0], /primary-model/);
  assert.match(urls[1], /primary-model/);
  assert.match(urls[2], /gemini-3\.5-flash-lite/);
});

test("opening a job from Career populates a sidebar even without an upload field", async () => {
  const { listingRecord, sameListing } = await import(
    "../extension/listing.mjs"
  );
  const listing = {
    owner: "me",
    company: "Acme",
    role: "Product Engineer",
    description: "Build the routing dashboard.",
  };
  const url = "https://ats.rippling.com/acme/jobs/123";
  const destination = url + "/apply";
  const listeners = {},
    storage = {},
    nodes = [],
    requests = [];
  const chrome = {
    storage: {
      session: {
        set: async (obj) => Object.assign(storage, obj),
        get: async () => storage,
      },
    },
    action: { onClicked: { addListener() {} } },
    runtime: {
      onMessage: {
        addListener(fn) {
          listeners.worker ??= fn;
        },
      },
    },
    tabs: {
      create: async (opts) => {
        assert.equal(opts.url, url);
        return { id: 7 };
      },
      get: async (id) => ({ id, url: destination }),
      query: async () => [
        { id: 9, url: "https://tools.ethanbonsall.com/career" },
      ],
      sendMessage: async (_, { payload }) => {
        if (!payload.action) return { owner: "me", blocks: [], fields: [] };
        requests.push(payload);
        return {
          text: "This is my draft.",
          pdf: btoa("%PDF-cover"),
          name: "Letter.pdf",
        };
      },
    },
    scripting: {
      executeScript: async () => [
        {
          documentId: "doc",
          result: {
            url: destination,
            title: "Apply",
            role: "Apply",
            heading: "Apply",
            labels: [],
            text: "Apply",
          },
        },
      ],
    },
  };
  const location = new URL("https://tools.ethanbonsall.com/career");
  const window = { addEventListener: (key, fn) => (listeners[key] = fn) };
  const code = async (name) =>
    (await readFile("extension/" + name + ".js", "utf8")).replace(
      /^import [^;]*;/gm,
      "",
    );
  runInNewContext(await code("worker"), { chrome, URL, listingRecord });
  chrome.runtime.sendMessage = (msg) =>
    new Promise((resolve) =>
      listeners.worker(
        msg,
        { origin: location.origin, url: location.href, frameId: 0 },
        resolve,
      ),
    );
  runInNewContext(await code("bridge"), {
    chrome,
    location,
    window,
    document: window,
  });
  const click = {
    target: {
      closest: () => ({
        dataset: { homebaseListing: JSON.stringify(listing) },
        href: url,
      }),
    },
    preventDefault() {},
  };
  listeners.click(click);
  assert.equal(storage["listing:7"], undefined);
  listeners.click({ ...click, isTrusted: true });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(storage["listing:7"].company, "Acme");
  const ids = {};
  function node(tag) {
    const e = {
      tag,
      append() {},
      setAttribute() {},
      querySelector() {
        return {};
      },
      addEventListener() {},
    };
    nodes.push(e);
    return e;
  }
  await runInNewContext(await code("popup"), {
    chrome,
    URL,
    URLSearchParams,
    atob,
    Blob,
    applicationPage,
    reviewRows,
    sameListing,
    protectedPage: () => false,
    location: {
      search:
        "?tab=7&origin=https://ats.rippling.com&path=/acme/jobs/123/apply",
    },
    document: {
      getElementById: (id) => (ids[id] ??= node(id)),
      createElement: node,
    },
    setInterval() {},
  });
  assert.equal(ids["jd-text"].value, listing.description);
  assert.equal(ids.role.textContent, listing.role);
  await nodes.find((n) => n.textContent === "Draft cover letter").onclick();
  assert.equal(requests[0].description, listing.description);
  assert.equal(requests[0].role, listing.role);
  assert.equal(requests[0].company, listing.company);
  assert.ok(nodes.some((n) => n.value === "This is my draft."));
  assert.ok(!nodes.some((n) => n.textContent === "Attach cover letter"));
});

test("application navigation keeps the matched job and separates ADP listings", async () => {
  const { sameListing } = await import("../extension/listing.mjs");
  const base = "https://workforcenow.adp.com/recruitment.html?cid=abc&jobId=";
  const record = { owner: "me", expires: Date.now() + 30000, url: base + "42" };
  assert.equal(sameListing(record, base + "43", "me"), false);
  const oracle = "https://company.oraclecloud.com/sites/CX/job/3369";
  assert.equal(
    sameListing({ ...record, url: oracle }, oracle + "/apply/section/1", "me"),
    true,
  );
  assert.equal(
    sameListing(
      { ...record, url: oracle },
      oracle.replace("3369", "7846") + "/apply/section/1",
      "me",
    ),
    false,
  );
});

test("Workday only drops a reviewed PDF in an unambiguous résumé zone", async () => {
  const { document } = amazon("My Experience");
  const events = [];
  let label = "Résumé/CV";
  const zone = {
    getClientRects: () => [1],
    querySelector: () => ({ disabled: false }),
    closest: () => ({
      getAttribute: () => "",
      querySelector: (s) =>
        s.startsWith("legend") ? { textContent: label } : null,
      querySelectorAll: () => [],
    }),
    dispatchEvent: (e) => events.push(e),
  };
  let zones = [zone];
  document.querySelectorAll = (s) =>
    s.includes("file-upload-drop-zone") ? zones : [];
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    document,
    location: new URL(
      "https://example.wd5.myworkdayjobs.com/careers/job/SWE/apply",
    ),
    File,
    atob,
    setTimeout: (fn) => fn(),
    DataTransfer: class {
      files = [];
      items = { add: (f) => this.files.push(f) };
    },
    DragEvent: class {
      constructor(type, init) {
        this.type = type;
        this.dataTransfer = init.dataTransfer;
      }
    },
  });
  const page = await run();
  assert.equal(page.hasResume, true);
  assert.equal(events.length, 0);
  const file = { name: "Tailored.pdf", pdf: btoa("%PDF-test") };
  label = "Transcript";
  await assert.rejects(run({ ...page, file }));
  label = "Résumé";
  zones = [zone, zone];
  assert.equal((await run()).hasResume, false);
  zones = [zone];
  document.body.innerText = file.name;
  assert.ok((await run({ ...page, file })).shown);
  assert.deepEqual(
    events.map((e) => e.type),
    ["dragenter", "dragover", "drop"],
  );
  assert.equal(events.at(-1).dataTransfer.files[0].name, file.name);
});

test("Workday multi-step pages keep the correct tenant and requisition", async () => {
  const { sameListing } = await import("../extension/listing.mjs");
  const url =
    "https://example.wd5.myworkdayjobs.com/jobs/job/NC/Software-Engineer_R12345";
  const record = { url, owner: "me", expires: Date.now() + 60000 };
  assert.ok(sameListing(record, url + "/apply/autofillCV", "me"));
  assert.ok(
    !sameListing(
      record,
      url.replace("12345", "12346") + "/apply/manually",
      "me",
    ),
  );
  assert.ok(
    !sameListing(
      record,
      url.replace("example", "other") + "/apply/manually",
      "me",
    ),
  );
});

test("Workday button[aria-haspopup=listbox] dropdowns scan options, skip helper input, and fill saved EEO values", async () => {
  let openList = null;
  const makeDropdown = (labelText, name, ariaLabel, optionsList) => {
    const btn = {
      tagName: "BUTTON",
      type: "button",
      name,
      id: "personalInfoUS--" + name,
      value: "",
      innerText: "Select One",
      isConnected: true,
      labels: [{ innerText: labelText }],
      getAttribute: (k) =>
        k === "aria-haspopup"
          ? "listbox"
          : k === "aria-label"
            ? ariaLabel
            : null,
      getClientRects: () => [{}],
      closest: (s) =>
        s === '[data-automation-id^="formField-"]'
          ? { querySelector: () => ({ innerText: labelText }) }
          : null,
      focus() {},
      click() {
        openList = {
          getAttribute: (k) => (k === "role" ? "listbox" : null),
          getClientRects: () => [{}],
          querySelector: () => null,
          querySelectorAll: () =>
            optionsList.map((text) => ({
              innerText: text,
              getAttribute: () => null,
              getClientRects: () => [{}],
              click() {
                btn.innerText = text;
                openList = null;
              },
            })),
        };
      },
      dispatchEvent(ev) {
        if (ev.key === "Escape") openList = null;
      },
    };
    const helperInput = {
      tagName: "INPUT",
      type: "text",
      value: "",
      previousElementSibling: btn,
      getAttribute: () => null,
      getClientRects: () => [{}],
      closest: () => null,
    };
    return [btn, helperInput];
  };

  const fields = [
    ...makeDropdown(
      "Please Select Your Gender",
      "gender",
      "Please Select Your Gender Select One",
      ["Male", "Female", "Decline"],
    ),
    ...makeDropdown("Are you Hispanic/Latino?", "hispanicOrLatino", null, [
      "Yes",
      "No",
    ]),
    ...makeDropdown(
      "Please Select Your Race/Ethnicity",
      "ethnicity",
      "Please Select Your Race/Ethnicity Select One",
      ["White (Not Hispanic or Latino)", "Black or African American"],
    ),
    ...makeDropdown(
      "If you believe you  belong to any of the protect Veteran Status below, please indicate by making the appropriate selection:",
      "veteranStatus",
      "If you believe you  belong to any of the protect Veteran Status below, please indicate by making the appropriate selection: Select One",
      [
        "I am not a protected veteran",
        "I identify as one or more of the classifications of protected veteran",
      ],
    ),
  ];

  const document = {
    title: "Candidate Information",
    body: { innerText: "Candidate Information" },
    querySelector: () => null,
    querySelectorAll: (sel) =>
      sel === '[role="listbox"]'
        ? openList
          ? [openList]
          : []
        : sel.includes("file-upload-drop-zone")
          ? []
          : fields,
    getElementById: () => null,
  };
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    document,
    location: new URL(
      "https://example.wd5.myworkdayjobs.com/jobs/job/NC/Engineer_R1/apply",
    ),
    getComputedStyle: () => ({ visibility: "visible" }),
    KeyboardEvent: class {
      constructor(type, init = {}) {
        this.type = type;
        Object.assign(this, init);
      }
    },
    setTimeout: (fn) => fn(),
  });

  const page = await run();
  assert.equal(page.labels.length, 4);
  assert.ok(page.labels.every((l) => l.type === "combobox"));

  const rows = reviewRows(page.labels, [
    ["Gender", "Male"],
    ["Are you Hispanic/Latino?", "No"],
    ["Race", "White"],
    ["Veteran status", "I am not a veteran"],
  ]);
  assert.equal(
    JSON.stringify(rows.map((r) => [r.source, r.value])),
    JSON.stringify([
      ["Saved", "Male"],
      ["Saved", "No"],
      ["Saved", "White (Not Hispanic or Latino)"],
      ["Saved", "I am not a protected veteran"],
    ]),
  );

  const filled = await run({ ...page, matches: rows });
  assert.equal(filled.count, 4);
  assert.equal((await run()).filled, 4);
});

test("eligibility and sponsorship use saved answers across phrasing, never citizenship or unrelated facts", () => {
  const fields = [
    ["Are you authorized to work in the United States?", "Yes"],
    ["Do you need employer sponsorship now?", "No"],
    ["Will you need employer sponsorship in the future?", "No"],
    ["Do you have the unrestricted right to work in the United States?", "Yes"],
  ];
  const rows = reviewRows(
    [
      "Are you eligible for employment in the U.S.? (required)",
      "Are you legally authorized to work in the US without visa sponsorship?",
      "Do you have unrestricted authorization to work in the USA?",
      "Will you now or in the future need visa sponsorship?",
      "Do you require sponsorship for work authorization?",
      "Are you a US citizen?",
      "Are you legally authorized to work in Canada?",
      "Will you require relocation and visa sponsorship?",
      "Have you ever been formally trained on how to use a forklift?",
    ].map((label, index) => ({ index, label, choices: ["Yes", "No"] })),
    fields,
  );
  assert.deepEqual(
    rows.map((r) => r.value),
    ["Yes", "Yes", "Yes", "No", "No", "", "", "", ""],
  );
  assert.equal(reviewRows([rows[0]], [])[0].value, "");
});
test("PrismHR nested options use their question and update in place without changing URL", async () => {
  const question = {
    innerText: "Are you eligible for employment in the U.S.? (required)",
  };
  const wrap = {
    previousElementSibling: question,
    closest: () => null,
    getAttribute: () => null,
    querySelector: () => null,
    querySelectorAll: () => controls,
  };
  const controls = ["Yes", "No"].map((value) => ({
    type: "radio",
    name: "job_assessment.question_1",
    tagName: "INPUT",
    getAttribute: (k) => (k === "aria-label" ? value : null),
    labels: [{ innerText: "" }],
    getClientRects: () => [{}],
    closest: (s) => (s.includes(".form-input-container") ? wrap : null),
  }));
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    location: new URL("https://example.prismhr-hire.com/job/123"),
    getComputedStyle: () => ({ visibility: "visible" }),
    document: {
      title: "Developer",
      body: { innerText: "" },
      querySelector: () => null,
      querySelectorAll: () => controls,
    },
  });
  const page = await run();
  assert.equal(page.labels.length, 1);
  assert.equal(
    page.labels[0].label,
    "Are you eligible for employment in the U.S.?",
  );
  assert.deepEqual([...page.labels[0].choices], ["Yes", "No"]);
  assert.equal((await run("watch"))[2], page.structure);
  question.innerText = "Have you held this position before?";
  assert.notEqual((await run("watch"))[2], page.structure);
});

test("application popups keep the correct listing across Hirebridge and PrismHR paths", async () => {
  const { sameListing } = await import("../extension/listing.mjs");
  const saved = {
    owner: "me",
    expires: Date.now() + 60000,
    url: "https://recruit.hirebridge.com/v3/Jobs/JobDetails.aspx?cid=8115&jid=355338",
  };
  const form =
    "https://recruit.hirebridge.com/v3/applicationv2/JobApplylogin.aspx?cid=8115&jid=355338";
  assert.ok(sameListing(saved, form, "me"));
  assert.equal(
    sameListing(saved, form.replace("355338", "355339"), "me"),
    false,
  );
  saved.url = "https://example.prismhr-hire.com/job/1234";
  assert.ok(sameListing(saved, saved.url + "/junior-developer", "me"));
  assert.equal(
    sameListing(saved, saved.url.replace("example", "other"), "me"),
    false,
  );
});

test("state codes, conditional UKG demographics, GPA and sponsorship use the saved bank", () => {
  const fields = [
    ["State", "NC"],
    ["GPA", "3.7"],
    ["Are you Hispanic/Latino?", "No"],
    ["Do you need employer sponsorship now?", "No"],
    ["Will you need employer sponsorship in the future?", "No"],
  ];
  const controls = [
    ["State/Province:", ["Alabama", "North Carolina"]],
    ["Ethnic Origin", ["Hispanic/Latino", "Not Hispanic/Latino"]],
    ["Please indicate your cumulative GPA.", []],
    [
      "Do you now, or will you in the future, require sponsorship for employment visa status (e.g., H-1B visa status, etc.) to work legally for our Company in the United States (Required)?",
      ["Yes", "No"],
    ],
    ["What is your visa status?", []],
  ].map(([label, choices], index) => ({ index, label, choices }));
  assert.deepEqual(
    reviewRows(controls, fields).map((row) => row.value),
    ["North Carolina", "Not Hispanic/Latino", "3.7", "No", ""],
  );
});
test("invalidated Career bridge leaves the original link active", async () => {
  const handlers = {};
  const page = { addEventListener: (name, fn) => (handlers[name] = fn) };
  runInNewContext(await readFile("extension/bridge.js", "utf8"), {
    window: page,
    document: page,
    location: { pathname: "/career" },
    chrome: {
      runtime: {
        sendMessage() {
          throw Error("Extension context invalidated");
        },
      },
    },
  });
  handlers.click({
    isTrusted: true,
    target: {
      closest: () => ({
        dataset: { homebaseListing: "{}" },
        href: "https://example.org/job",
      }),
    },
    preventDefault() {
      assert.fail("navigation was cancelled");
    },
  });
});

test("Hirebridge confirmation and bilingual questions use the right profile fields", () => {
  const rows = [
    ["Verify Email Address", []],
    ["Cell Phone", []],
    [
      "Do you currently have legal authorization to work in the Unites States?",
      ["Yes", "No"],
    ],
    ["GENDER / GÉNERO", ["Female", "Male"]],
    ["RACE/ETHNICITY / RAZA/ETNICIDAD", ["White (not Hispanic or Latino)"]],
    ["Veteran status", ["YES I am a veteran", "NO I am not a veteran"]],
  ].map(([label, choices], index) => ({ index, label, choices }));
  const bank = [
    ["Email", "name@example.com"],
    ["Phone", "5550101"],
    ["Gender", "Male"],
    ["Race", "White"],
    ["Are you Hispanic/Latino?", "No"],
    ["Veteran status", "I am not a veteran"],
    ["Are you authorized to work in the United States?", "Yes"],
  ];
  assert.deepEqual(
    reviewRows(rows, bank).map((r) => r.value),
    [
      "name@example.com",
      "5550101",
      "Yes",
      "Male",
      "White (not Hispanic or Latino)",
      "NO I am not a veteran",
    ],
  );
});

test("US employment visa petition uses explicit current and future sponsorship answers", () => {
  const q = [
    {
      label:
        "Will you now or in the future require Advantive to file a petition or application for employment-based visa status on your behalf to begin or continue employment with our company?",
      index: 0,
      choices: ["Yes", "No"],
    },
  ];
  const fields = [
    ["Do you need employer sponsorship now?", "No"],
    ["Will you need employer sponsorship in the future?", "No"],
  ];
  assert.equal(reviewRows(q, fields)[0].value, "No");
  assert.equal(reviewRows(q, fields.slice(0, 1))[0].value, "");
});

test("a confirmed non-veteran answer can be reused across portals", () => {
  const q = [
    { label: "Are you a protected veteran?", index: 0, choices: ["Yes", "No"] },
  ];
  assert.equal(
    reviewRows(q, [["Veteran status", "NO I am not a veteran"]])[0].value,
    "No",
  );
});

test("title-first employers scope role, office location and segmented dates to one job", () => {
  const work = [
    {
      role: "Analyst",
      company: "Lab",
      city: "Durham",
      state: "NC",
      start: "Aug 2026",
      end: "2026-12",
      description: "Research",
    },
  ];
  const labels = [
    "Job Title",
    "Company / Organization",
    "Location",
    "From month",
    "From year",
    "To month",
    "To year",
    "Role Description",
  ].map((label, index) => ({
    label,
    index,
    employmentGroup: 1,
    spin: true,
    choices: [],
  }));
  assert.deepEqual(
    reviewRows(labels, [["Current Location", "Raleigh"]], [], work).map(
      (r) => r.value,
    ),
    ["Analyst", "Lab", "Durham, NC", "08", "2026", "12", "2026", "Research"],
  );
});
test("posted-location eligibility requires a US location and inferred answers stay drafts", () => {
  const fields = [
    ["Are you authorized to work in the United States?", "Yes"],
    ["Do you need employer sponsorship now?", "No"],
    ["Will you need employer sponsorship in the future?", "No"],
  ];
  const labels = [
    "Are you legally authorized to work in any of the posted location for this requisition?",
    "Will you now or in the future require sponsorship for an employment visa for any of the posted locations (for example, if you are on a temporary visa)?",
    "Are you a government official?",
  ].map((label, index) => ({ index, label, choices: ["Yes", "No"] }));
  const ai = [{ id: "2", question: labels[2].label, answer: "No" }];
  assert.deepEqual(
    reviewRows(labels, fields, ai).map((r) => r.source),
    ["Needs answer", "Needs answer", "Gemini"],
  );
  assert.deepEqual(
    reviewRows(
      labels.map((r) => ({ ...r, usPosting: true })),
      fields,
      ai,
    ).map((r) => r.value),
    ["Yes", "No", "No"],
  );
});

test("UKG fills one skill and keeps the link title paired to its own URL", () => {
  const labels = [
    { index: 0, label: "Skills", skillPicker: true, usedSkills: ["Python"] },
    { index: 1, label: "Link Title", linkSlot: 1, linkKind: "title" },
    { index: 2, label: "URL", linkSlot: 1, linkKind: "url" },
  ];
  assert.deepEqual(
    reviewRows(labels, [
      ["Skills", "Python, Java, C++"],
      ["LinkedIn", "https://linkedin.com/in/person"],
      ["Website", "https://example.org/"],
    ]).map((r) => r.value),
    ["Java", "Website", "https://example.org/"],
  );
});

test("UKG education uses expected graduation and never borrows employment dates", () => {
  const labels = [
    "School Name",
    "Level of Education / Degree",
    "Major",
    "From year",
    "To month",
    "To year",
  ].map((label, index) => ({
    label,
    index,
    choices:
      label === "To month"
        ? ["Apr", "May", "Jun"]
        : label === "Major"
          ? ["Computer Science", "Mathematics"]
          : [],
  }));
  const fields = [
    ["School", "Example University"],
    ["Degree", "Bachelor's Degree"],
    ["Discipline", "Computer Science"],
    ["Graduation date", "May 9, 2027"],
  ];
  const rows = reviewRows(
    labels,
    fields,
    [],
    [{ start: "May 2025", end: "Dec 2026" }],
  );
  assert.deepEqual(
    rows.map((r) => r.value),
    [
      "Example University",
      "Bachelor's Degree",
      "Computer Science",
      "",
      "May",
      "2027",
    ],
  );
});

test("Workday month 12 is inserted as one input event and verified against the committed value", async () => {
  const { document } = amazon("My Experience");
  const received = [];
  class Control {
    constructor(id, label) {
      this.id = id;
      this.name = id;
      this.labels = [{ innerText: label }];
      this.tagName = "INPUT";
      this.type = "text";
      this.isConnected = true;
      this.value = "";
    }
    get value() {
      return this.text;
    }
    set value(value) {
      this.text = value;
    }
    getAttribute(name) {
      return name === "aria-valuetext" ? this.committed || "MM" : null;
    }
    getClientRects() {
      return [{}];
    }
    closest() {
      return null;
    }
    focus() {}
    blur() {}
    dispatchEvent(e) {
      if (e.type === "input") {
        received.push(e.data);
        this.committed = e.data;
      }
    }
  }
  const controls = [
    "Job Title",
    "Company",
    "Month",
    "Year",
    "Month",
    "Year",
  ].map((name, i) => new Control(String(i), name));
  document.querySelectorAll = (s) =>
    s.startsWith("input,textarea") ? controls : [];
  document.querySelector = () => null;
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    document,
    location: new URL("https://example.wd5.myworkdayjobs.com/job/RTP-US/apply"),
    HTMLInputElement: Control,
    Event,
    InputEvent: class {
      constructor(type, opts) {
        this.type = type;
        Object.assign(this, opts);
      }
    },
    setTimeout: (fn) => fn(),
    getComputedStyle: () => ({ visibility: "visible" }),
  });
  const page = await run();
  const target = page.labels.find((f) => f.label === "To month");
  assert.ok(target?.spin);
  const result = await run({ ...page, matches: [{ ...target, value: "12" }] });
  assert.deepEqual(received, ["12"]);
  assert.equal(result.count, 1);
});

test("Workday listbox aria-label strips trailing Select One Required and safe relocation checkbox fills", async () => {
  const { document } = amazon("My Information");
  let relocChecked = false;
  const listboxBtn = {
    tagName: "BUTTON",
    type: "button",
    id: "phoneNumber--phoneType",
    name: "phoneType",
    innerText: "Select One",
    value: "",
    isConnected: true,
    getAttribute: (k) =>
      k === "aria-haspopup"
        ? "listbox"
        : k === "aria-label"
          ? "Phone Device Type Select One Required"
          : null,
    getClientRects: () => [{}],
    closest: () => null,
    focus() {},
    click() {},
  };
  const relocBox = {
    tagName: "INPUT",
    type: "checkbox",
    id: "WillingToRelocate",
    name: "WillingToRelocate",
    labels: [{ innerText: "Willing to relocate" }],
    isConnected: true,
    get checked() {
      return relocChecked;
    },
    getAttribute: () => null,
    getClientRects: () => [{}],
    closest: () => null,
    click() {
      relocChecked = true;
    },
  };
  const consentBox = {
    tagName: "INPUT",
    type: "checkbox",
    id: "disclosure_agree",
    name: "disclosure_agree",
    labels: [{ innerText: "I agree to the terms and disclosure" }],
    isConnected: true,
    checked: false,
    getAttribute: () => null,
    getClientRects: () => [{}],
    closest: () => null,
    click() {
      throw Error("Must never check consent");
    },
  };
  document.querySelectorAll = (s) =>
    s.startsWith("input,textarea") ? [listboxBtn, relocBox, consentBox] : [];
  document.querySelector = () => null;
  const run = runInNewContext("(" + applicationPage.toString() + ")", {
    document,
    location: new URL("https://cisco.wd5.myworkdayjobs.com/en-US/Cisco_Careers/job/x/apply"),
    Event,
    setTimeout: (fn) => fn(),
    getComputedStyle: () => ({ visibility: "visible" }),
  });
  const page = await run();
  assert.deepEqual(
    JSON.stringify(page.labels.map((l) => l.label)),
    JSON.stringify(["Phone Device Type", "Willing to relocate"]),
  );
  const relocMatch = reviewRows(page.labels, [
    ["Are you willing to relocate within the US?", "Yes"],
  ]).find((r) => r.label === "Willing to relocate");
  assert.equal(relocMatch.value, "Yes");
  const applied = await run({ ...page, matches: [relocMatch] });
  assert.equal(applied.count, 1);
  assert.equal(relocChecked, true);
});
