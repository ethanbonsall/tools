import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeApplication,
  followUpDays,
  expired,
} from "../lib/applicationTiming.ts";
import {
  employerGuard,
  mergeOpenings,
  newsletterJobs,
  DAY,
} from "../lib/dailyDiscovery.ts";
import { protectedPage } from "../extension/review.mjs";
import { matchPage, applicationPage } from "../extension/assist.mjs";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
const now = Date.parse("2026-12-19T22:00:00Z");
const ago = (days) => new Date(now - days * DAY).toISOString();
test("72h expiry, 7 day follow-up and retained application history", () => {
  assert.ok(expired(ago(3), now));
  assert.ok(!expired(ago(3), now - 1));
  const app = {
    status: "Ready",
    source: "Manual",
    created_at: ago(1),
    stage_history: [{ stage: "Saved", postedAt: ago(3) }],
  };
  assert.equal(activeApplication(app, now), false);
  const sent = { ...app, status: "Applied", applied_at: ago(7) };
  assert.ok(activeApplication(sent, now));
  assert.equal(followUpDays(sent, now), 7);
  assert.equal(followUpDays({ ...sent, last_email_at: ago(2) }, now), 0);
  assert.equal(followUpDays({ ...sent, status: "Accepted" }, now), 0);
});
test("one 70% queue deduplicates newsletter matches, board jobs and tracked records", () => {
  const row = {
    listing_id: "12345678-1234-1234-1234-123456789abc",
    received: ago(1),
    details: {
      company: "Sample",
      role: "Engineer",
      matched: [],
      location: "Remote",
      score: 70,
      posted: ago(2),
    },
  };
  const [j] = newsletterJobs([row], now);
  assert.equal(j.fitScore, 0);
  assert.deepEqual(mergeOpenings([j], [], now), []);
  j.fitScore = 70;
  for (const patch of [{ posted: ago(3) }])
    assert.deepEqual(
      newsletterJobs([{ ...row, details: { ...row.details, ...patch } }], now),
      [],
    );
  assert.equal(
    mergeOpenings([j, { ...j, externalId: "abc" }], [], now).length,
    1,
  );
  assert.equal(mergeOpenings([j], [j], now).length, 0);
  assert.equal(mergeOpenings([{ ...j, fitScore: 69 }], [], now).length, 0);
});
test("blocked employer aliases work across the worker and web", () => {
  const blocks = ["Example Partners", "XYZ"];
  for (const description of [
    "Member of ExamplePartners",
    "A subsidiary of X.Y.Z.",
    "Example\u200bPartners",
  ]) {
    const job = {
      company: "Other",
      url: "https://example.org",
      blocks,
      description,
    };
    assert.ok(employerGuard(blocks)(job));
    assert.ok(protectedPage(job, description));
  }
});
test("toolbar matches exact saved fields and excludes consent", () => {
  const labels = [
    "Email address",
    "Given name",
    "I agree",
    "Signature",
    "Email address of reference",
  ].map((label, index) => ({ label, index }));
  const matches = matchPage(labels, [
    ["Email", "e"],
    ["First name", "F"],
    ["I agree", "Yes"],
    ["Signature", "S"],
  ]);
  assert.deepEqual(
    matches.map((m) => m.value),
    ["e", "F"],
  );
  assert.doesNotMatch(applicationPage.toString(), /submit|fetch\(/);
});
test("batch requires a real click and limits every selected URL to one use", async () => {
  const handlers = {},
    sent = [];
  const window = {
    addEventListener: (name, fn) => (handlers[name] = fn),
    postMessage() {},
  };
  const location = {
    pathname: "/career",
    origin: "https://tools.ethanbonsall.com",
  };
  runInNewContext(await readFile("extension/bridge.js", "utf8"), {
    window,
    document: window,
    location,
    chrome: { runtime: { id: "test", sendMessage: (payload) => sent.push(payload.url) } },
  });
  handlers.click({
    isTrusted: true,
    target: { closest: () => ({ dataset: { homebaseBatch: '["a","b"]' } }) },
  });
  for (const url of ["x", "a", "a", "b", "b"])
    await handlers.message({
      source: window,
      origin: location.origin,
      data: { type: "homebase-fill", payload: { url } },
    });
  assert.deepEqual(sent, ["a", "b"]);
});
test("worker retrieves the transcript only for a dedicated field on an allowed form", async () => {
  const code = (await readFile("extension/worker.js", "utf8")).replace(
    /^import [^;]*;/gm,
    "",
  );
  const { target, inspectForm, fill, isTranscriptField } = await import(
    "../extension/review.mjs"
  );
  const url = "https://job-boards.greenhouse.io/example/jobs/123";
  for (const [labels, text, expected] of [
    [[], "", 0],
    [["Résumé and transcript"], "", 0],
    [["Academic Transcript"], "Restricted", 0],
    [["Transcript"], "", 1],
  ]) {
    let requests = 0;
    const chrome = {
      action: { onClicked: { addListener() {} } },
      runtime: { onMessage: { addListener() {} } },
      tabs: {
        create: async () => ({ id: 1 }),
        get: async () => ({ status: "complete", url }),
        sendMessage: async () => {
          requests++;
          return { filename: "T.pdf", pdfBase64: "JVBER123" };
        },
      },
      scripting: {
        executeScript: async ({ func }) => [
          {
            documentId: "verified",
            result:
              func === inspectForm
                ? { url, ready: true, text, transcriptLabels: labels }
                : { count: 1 },
          },
        ],
      },
    };
    const open = runInNewContext(code + "\nopenReview", {
      chrome,
      target,
      inspectForm,
      fill,
      isTranscriptField,
      protectedPage,
      setTimeout: (fn) => fn(),
    });
    await open(
      {
        company: "Example",
        owner: "test",
        url,
        blocks: ["Restricted"],
        pdf: "JVBER123",
      },
      { tab: { id: 2 } },
    );
    assert.equal(requests, expected);
  }
});

test("Gemini drafts stop before loading a PDF or contacting the extension until approved", async () => {
  const ts = (await import("typescript")).default;
  const source = await readFile("components/career/Autofill.tsx", "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  let mutation,
    pdfReads = 0,
    sent,
    receive;
  const draft = {
    question: "Why work here?",
    answer: "Model draft",
    id: "why",
  };
  const api = {
    useState: (v) => [v, () => {}],
    useMutation: (options) => {
      mutation = options.mutationFn;
      return {};
    },
    useImperativeHandle: () => {},
    useQueryClient: () => ({}),
    jsx: (type, props) => (typeof type === "function" ? type(props) : null),
    jsxs: () => null,
    target: (url) => url,
    employerGuard: () => () => false,
    fillAnswers: () => [],
    contactDraft: () => [],
    extraFields: () => [],
    mergeQuestions: () => [],
    filterAnswerableQuestions: (qs) => qs,
    careerRequest: async () => ({
      ok: true,
      json: async () => ({ answers: [draft] }),
    }),
  };
  const exports = {};
  const location = { origin: "https://tools.ethanbonsall.com" };
  const window = {
    addEventListener: (_, fn) => (receive = fn),
    removeEventListener() {},
    postMessage: (msg) => {
      sent = msg.payload;
      receive({
        source: window,
        origin: location.origin,
        data: { type: "homebase-result", id: msg.id, result: { count: 1 } },
      });
    },
  };
  runInNewContext(js, {
    exports,
    require: () => api,
    navigator: { onLine: true },
    crypto,
    location,
    window,
    setTimeout,
    clearTimeout,
  });
  exports.Autofill({
    profile: {
      targeting: { excludedCompanies: [] },
      skills: [],
      experiences: [],
      projects: [],
      education: [],
    },
    url: "https://example.org",
    company: "Example",
    role: "Engineer",
    snapshot: { targetCompany: "Example", targetRole: "Engineer" },
    loadPdf: async () => {
      pdfReads++;
      return "JVBERPDF";
    },
    blocks: [],
    questions: [draft],
  });
  await mutation();
  assert.equal(pdfReads, 0);
  assert.equal(sent, undefined);
  await mutation([{ ...draft, answer: "Reviewed" }]);
  assert.equal(sent.fields[0][1], "Reviewed");
  assert.equal(sent.transcript, undefined);
  await mutation([]);
  assert.equal(sent.fields.length, 0);
});

test("rolling queue combines multiple days, expires by posting time and never resets age on rescan", () => {
  const role = (i, postedAt) => ({
    company: "Example " + i,
    role: "Engineer",
    externalId: String(i),
    postedAt,
    fitScore: 88,
  });
  const recent = role(1, ago(0.1)),
    yesterday = role(2, ago(1.6)),
    older = role(3, ago(2.99));
  const jobs = [
    recent,
    yesterday,
    older,
    older,
    role(4, ago(3)),
    role(5, ""),
    role(6, ago(-1)),
  ];
  assert.deepEqual(mergeOpenings(jobs, [], now), [recent, yesterday, older]);
  assert.deepEqual(mergeOpenings(jobs, [recent], now + DAY * 0.02), [
    yesterday,
  ]);
  assert.deepEqual(
    newsletterJobs(
      [
        {
          listing_id: "12345678-1234-1234-1234-123456789abc",
          received: ago(0.1),
          details: { company: "Acme", role: "SWE" },
        },
      ],
      now,
    ),
    [],
  );
});
