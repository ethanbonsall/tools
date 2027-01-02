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
    chrome: { runtime: { id: "test", sendMessage: (payload) => sent.push(payload) } },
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
        gradDate: "May 9, 2027",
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

import { inspectForm } from "../extension/review.mjs";
import { suggestedAnswer } from "../lib/employerQuestions.ts";
test("a school option alone never determines the employer", () => {
  const select = {
    closest: () => ({
      querySelector: () => ({
        textContent: "Please select your college or University:✱",
      }),
    }),
  };
  const text = (value, school) => ({
    textContent: value,
    parentElement: {
      closest: (selector) => (selector === "select" && school ? select : null),
    },
  });
  const job = { company: "Example", blocks: ["Blocked Company"], url: lever };
  const check = (body) => {
    const nodes = [text("Blocked Company University", true), text(body, false)];
    const document = {
      title: "Job",
      querySelectorAll: () => [select],
      querySelector: () => true,
      createTreeWalker: () => ({
        nextNode() {
          this.currentNode = nodes.shift();
          return this.currentNode;
        },
      }),
    };
    const result = runInNewContext("(" + inspectForm.toString() + ")()", {
      document,
      location: new URL(lever),
      NodeFilter: { SHOW_TEXT: 4 },
    });
    return protectedPage(job, result.text);
  };
  assert.equal(check("Engineering"), false);
  assert.equal(check("A subsidiary of Blocked Company"), true);
});
test("saved multiple preferences require matching available choices", () => {
  const q = {
    question: "Choose areas",
    multiple: true,
    choices: ["A", "B", "C"],
  };
  assert.equal(
    suggestedAnswer(q, [{ question: q.question, answer: "B\nA" }], []),
    "B\nA",
  );
  assert.equal(
    suggestedAnswer(q, [{ question: q.question, answer: "B\nD" }], []),
    "",
  );
  assert.equal(
    suggestedAnswer(
      {
        question:
          "Will you now or in the future require sponsorship for work authorization?",
        choices: ["Yes", "No"],
      },
      ["now", "future"].map((k) => ({
        id: "screening-sponsorship-" + k,
        question: k,
        answer: "No",
      })),
      [],
    ),
    "No",
  );
});

test("Veeva Lever questions map unrestricted work auth, GPA, graduation, post-grad experience, and Raleigh relocation", () => {
  const answers = [
    { id: "screening-us-authorization", question: "auth", answer: "Yes" },
    { id: "screening-sponsorship-now", question: "now", answer: "No" },
    { id: "screening-sponsorship-future", question: "future", answer: "No" },
    { id: "screening-relocation", question: "reloc", answer: "Yes" },
  ];
  const hints = { location: "Raleigh, NC, USA", gpa: "3.85 / 4.0", gradDate: "May 2027" };
  assert.equal(
    suggestedAnswer(
      {
        question: "Do you have the unrestricted right to work in the United States?",
        choices: ["Yes", "No"],
      },
      answers,
      [],
      [],
      hints,
    ),
    "Yes",
  );
  assert.equal(
    suggestedAnswer(
      {
        question: "Will you now or in the future require sponsorship for work authorization?",
        choices: ["Yes", "No"],
      },
      answers,
      [],
      [],
      hints,
    ),
    "No",
  );
  assert.equal(
    suggestedAnswer(
      {
        question: "Please specify the overall average grade (GPA) for your last/current degree:",
        choices: ["3.7 - 4.0", "3.3 - 3.69", "3.0 - 3.29", "2.7 - 2.99", "< 2.7"],
      },
      answers,
      [],
      [],
      hints,
    ),
    "3.7 - 4.0",
  );
  assert.equal(
    suggestedAnswer(
      {
        question: "What is Your Expected Graduation Date?",
        choices: [
          "December 2027 or later",
          "Spring 2027",
          "December 2026",
          "Spring 2026",
        ],
      },
      answers,
      [],
      [],
      hints,
    ),
    "Spring 2027",
  );
  assert.equal(
    suggestedAnswer(
      {
        question: "Please specify how many years of full-time, post-graduate work experience you have:",
        choices: ["0 years", "1-2 years", "More than 2 years"],
      },
      answers,
      [],
      [],
      hints,
    ),
    "0 years",
  );
  assert.equal(
    suggestedAnswer(
      {
        question: "This position requires you to work 5 days/week for your first 3 years. Are you currently located in, or willing to relocate to Raleigh?",
        choices: ["Yes", "No"],
      },
      answers,
      [],
      [],
      hints,
    ),
    "Yes",
  );
});

import { matchPage } from "../extension/assist.mjs";
test("work history, education, and conditional sponsorship fields match contextually", () => {
  const fields = [
    ["City", "Chapel Hill"],
    ["State", "NC"],
    ["Current company", "Marsh McLennan Agency"],
    ["Current job title", "Data Analytics Intern"],
    ["Current job description", "Built internal data dashboard tool."],
    ["Current job start date", "May 2026"],
    ["Current job end date", "August 2026"],
    ["Current job city", "Charlotte"],
    ["Current job state", "NC"],
    ["School", "University of North Carolina at Chapel Hill"],
    ["Discipline", "Computer Science"],
    ["Graduation date", "May 2027"],
    [
      "Do you currently, or will you in the future, require sponsorship for employment authorization?",
      "No",
    ],
  ];
  const labels = [
    "If you require sponsorship for employment (now or in the future) or if you rely on someone else for your visa, please explain.",
    "Company Name",
    "Company Phone",
    "Address",
    "City",
    "State",
    "Position Title",
    "Description, Duties, and Responsibilities",
    "Start Date",
    "End Date",
    "Supervisor's Name",
    "Reason for Leaving",
    "School or Institution",
    "Major/Discipline",
  ].map((label, index) => ({ index, label }));
  assert.equal(matchPage([labels[0]], fields).length, 0);
  fields.push(["Do you rely on someone else for your visa?", "No"]);
  const matched = Object.fromEntries(
    matchPage(labels, fields).map((m) => [m.label, m.value]),
  );
  assert.match(
    matched[labels[0].label],
    /N\/A - I do not require sponsorship/,
  );
  assert.equal(matched["Company Name"], "Marsh McLennan Agency");
  assert.equal(matched["City"], "Charlotte");
  assert.equal(matched["State"], "NC");
  assert.equal(matched["Position Title"], "Data Analytics Intern");
  assert.equal(
    matched["Description, Duties, and Responsibilities"],
    "Built internal data dashboard tool.",
  );
  assert.equal(matched["Start Date"], "May 2026");
  assert.equal(matched["End Date"], "August 2026");
  assert.equal(
    matched["School or Institution"],
    "University of North Carolina at Chapel Hill",
  );
  assert.equal(matched["Major/Discipline"], "Computer Science");
  assert.equal(matched["Company Phone"], undefined);
  assert.equal(matched["Supervisor's Name"], undefined);
  assert.equal(matched["Reason for Leaving"], undefined);

  // Outside a work history section, City/State use the candidate's home location.
  const personal = Object.fromEntries(
    matchPage(
      [
        { index: 0, label: "City" },
        { index: 1, label: "State" },
      ],
      fields,
    ).map((m) => [m.label, m.value]),
  );
  assert.equal(personal.City, "Chapel Hill");
  assert.equal(personal.State, "NC");

  // Never auto-fill "N/A" when the candidate actually requires sponsorship.
  const needsSponsor = matchPage(
    [labels[0]],
    [
      [
        "Do you currently, or will you in the future, require sponsorship for employment authorization?",
        "Yes",
      ],
    ],
  );
  assert.equal(needsSponsor.length, 0);

  // Inside a work history section without saved job location, never fall back to home city/state.
  const noJobLoc = Object.fromEntries(
    matchPage(
      [
        { index: 0, label: "Company Name" },
        { index: 1, label: "City" },
        { index: 2, label: "State" },
      ],
      [
        ["City", "Chapel Hill"],
        ["State", "NC"],
        ["Current company", "Sheetz"],
      ],
    ).map((m) => [m.label, m.value]),
  );
  assert.equal(noJobLoc["Company Name"], "Sheetz");
  assert.equal(noJobLoc.City, undefined);
  assert.equal(noJobLoc.State, undefined);
});

test("employer-specific facts stay in the right row and never fall back to a generic answer", async () => {
  const {reviewRows} = await import("../extension/assist.mjs");
  const labels = ["City","Company Name","City","End Date","Supervisor's Name","Company Name","Company Phone","Address","Position Title","Reason for Leaving","Company Name","City","School or Institution","Major/Discipline"].map((label,index)=>({label,index}));
  const saved = [["City","Home"],["Supervisor's Name","Wrong employer"],["School","UNC"],["Discipline","CS and Data Science"]];
  const work = [{company:"Current",city:"Durham",end:""},{company:"Previous",phone:"555",address:"Main St",role:"Intern",reason:"Term ended"}];
  const rows = reviewRows(labels,saved,[{id:"4",question:labels[4].label,answer:"Guess"}],work);
  assert.deepEqual(rows.map(r=>r.value),["Home","Current","Durham","","","Previous","555","Main St","Intern","Term ended","","","UNC","CS and Data Science"]);
  const resumed = reviewRows([
    {index:1,label:"City",employmentGroup:1,existingEmployer:"Unknown"},
    {index:2,label:"Position Title",employmentGroup:2,existingEmployer:"Previous"},
  ],saved,[],work);
  assert.deepEqual(resumed.map(row=>row.value),["","Intern"]);
  assert.ok(rows[4].employment && rows[4].factual);
  assert.equal(reviewRows([{index:1,label:"If you need sponsorship, explain."}],[["Will you need employer sponsorship in the future?","No"]])[0].value,"");
});

test("past availability suggests today while a future start stays fixed", () => {
  const q = { id: "screening-start-date", question: "Earliest available start date" };
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/New_York" });
  assert.equal(suggestedAnswer(q, [{ ...q, answer: "2020-01-01" }], []), today);
  assert.equal(suggestedAnswer(q, [{ ...q, answer: "2099-05-09" }], []), "2099-05-09");
});

test("prior employment, relocation, and EEO synonym matching generalize across ATS variants", async () => {
  const { reviewRows } = await import("../extension/assist.mjs");
  const work = [
    { company: "University of North Carolina – AMPLab", role: "ML Research Assistant" },
    { company: "Marsh McLennan Agency", role: "Software Engineer Intern" },
    { company: "Sheetz", role: "Software Engineer Intern" },
  ];
  const fields = [
    ["Gender", "Male"],
    ["Are you Hispanic/Latino?", "No"],
    ["Disability status", "No disability"],
    ["Veteran status", "NO I am not a veteran"],
    ["Are you willing to relocate within the US?", "Yes"],
    ["Open to on-site work?", "Yes"],
  ];
  const labels = [
    {
      index: 0,
      label: "Have you ever worked before at Medical Mutual of Ohio or its Family of Companies (Required)?",
      choices: ["Yes", "No"],
    },
    {
      index: 1,
      label: "Have you ever worked at Sheetz?",
      choices: ["Yes", "No"],
    },
    {
      index: 2,
      label: "Have you ever been issued a Cisco Employee ID or Cisco email address?",
      choices: ["Yes", "No"],
    },
    {
      index: 3,
      label: "Have you ever worked for our company?",
      choices: ["Yes", "No"],
    },
    {
      index: 4,
      label: "Have you ever worked with Python?",
      choices: ["Yes", "No"],
    },
    {
      index: 5,
      label: "This role requires you to be on-site in Pittsburgh, PA 5 days a week. Are you currently located or willing to relocate within a commutable distance?",
      choices: ["Yes", "No"],
    },
    {
      index: 6,
      label: "Please select your gender",
      choices: ["Man", "Woman", "Non-binary"],
    },
    {
      index: 7,
      label: "Ethnic Origin",
      choices: ["Hispanic/Latino", "Not Hispanic/Latino"],
    },
    {
      index: 8,
      label: "Do you have a disability?",
      choices: ["Yes, I have a disability", "No, I do not have a disability and have not had one in the past"],
    },
    {
      index: 9,
      label: "Do you have any relatives who are currently employed by Medical Mutual of Ohio?",
      choices: ["Yes", "No"],
    },
  ];
  const rows = reviewRows(labels, fields, [], work, "Advantive");
  assert.deepEqual(
    rows.map((r) => r.value),
    [
      "No",
      "Yes",
      "No",
      "No",
      "",
      "Yes",
      "Man",
      "Not Hispanic/Latino",
      "No, I do not have a disability and have not had one in the past",
      "",
    ],
  );
});
