import assert from "node:assert/strict";
import test from "node:test";
import {
  screening,
  setAnswer,
  fillAnswers,
  invalidNumber,
} from "../lib/screening.ts";
import { normalizeProfile, transitionStatus } from "../lib/career.ts";
import { tailoringFacts } from "../lib/resumeAi.ts";

const [authorized, now, future] = screening;

test("screening has unique IDs, no assumed eligibility and independently clearable sponsorship answers", () => {
  assert.equal(new Set(screening.map((f) => f.id)).size, 12);
  assert.deepEqual(fillAnswers([], []), []);
  const answers = setAnswer(setAnswer([], now, "No"), future, "Yes");
  assert.equal(answers.length, 2);
  assert.deepEqual(setAnswer(answers, now, ""), [answers[1]]);
  assert.equal(setAnswer(answers, future, "No").length, 2);
});

test("answers stay private, per-application edits survive re-fill, and review never marks a submission", () => {
  const custom = {
    id: "custom",
    question: "Notice period",
    answer: "Two weeks",
  };
  const defaults = setAnswer([custom], authorized, "Yes");
  const profile = normalizeProfile({
    qa_defaults: defaults,
    targeting: { salaryMin: 75000, excludedCompanies: ["Private"] },
  });
  const answers = fillAnswers([], profile.qa_defaults);
  assert.equal(answers.length, 2);
  answers[0].answer = "No";
  const refill = fillAnswers(answers, defaults);
  assert.equal(refill[0].answer, "No");
  assert.equal(profile.qa_defaults[1].answer, "Yes");
  assert.deepEqual(fillAnswers([], [{ ...custom, answer: "  " }]), []);
  assert.doesNotMatch(
    JSON.stringify(tailoringFacts(profile)),
    /Notice period|sponsorship|75000|Private|Two weeks/,
  );
  const ready = transitionStatus(
    {
      status: "Saved",
      qa_answers: refill,
      stage_history: [],
      applied_at: null,
    },
    "Ready",
  );
  assert.equal(ready.status, "Ready");
  assert.equal(ready.applied_at, null);
  assert.deepEqual(ready.qa_answers, refill);
});

test("travel accepts zero through 100 and salary is optional and nonnegative", () => {
  const percent = screening.find((f) => f.kind === "percent");
  const salary = screening.find((f) => f.kind === "salary");
  for (const value of ["0", "100", ""])
    assert.equal(invalidNumber(percent, value), false);
  for (const value of ["101", "-1", "1.5"])
    assert.equal(invalidNumber(percent, value), true);
  for (const value of ["75000", ""])
    assert.equal(invalidNumber(salary, value), false);
  assert.equal(invalidNumber(salary, "-1"), true);
});

import {
  boardEndpoint,
  employerQuestions,
  mergeQuestions,
} from "../lib/employerQuestions.ts";

test("public form lookup only uses Greenhouse paths and drops tracking, credentials and unrelated fields", () => {
  assert.equal(
    boardEndpoint(
      "https://job-boards.greenhouse.io/demo/jobs/123?tracking=abc",
    ),
    "https://boards-api.greenhouse.io/v1/boards/demo/jobs/123?questions=true",
  );
  assert.equal(
    boardEndpoint("https://boards.greenhouse.io.example.org/demo/jobs/123"),
    null,
  );
  assert.equal(boardEndpoint("https://example.org"), null);
  const questions = employerQuestions({
    questions: [
      { label: "Email", fields: [{ name: "email", type: "input_text" }] },
      { label: "Resume", fields: [{ name: "resume", type: "input_file" }] },
      {
        label: "Are you authorized without sponsorship?",
        required: true,
        fields: [
          {
            name: "question_42",
            type: "multi_value_single_select",
            values: [{ label: "Yes" }, { label: "No" }],
          },
        ],
      },
      {
        label: "Languages",
        fields: [
          {
            name: "question_43[]",
            type: "multi_value_multi_select",
            values: [{ label: "Python" }],
          },
        ],
      },
    ],
    demographic_questions: [{ label: "Private" }],
  });
  assert.equal(questions.length, 2);
  assert.equal(questions[1].multiple, true);
  assert.deepEqual(questions[0].choices, ["Yes", "No"]);
  const answers = mergeQuestions(setAnswer([], authorized, "Yes"), questions);
  assert.equal(answers[1].answer, "");
  assert.equal(answers[1].required, true);
});

import { leverQuestions, suggestedAnswer } from "../lib/employerQuestions.ts";
test("Lever allows only public forms, skips demographics, never guesses authorization", () => {
  const url = "https://jobs.lever.co/demo/12345678-1234-1234-1234-123456789abc";
  assert.equal(boardEndpoint(url + "?src=a"), url + "/apply");
  assert.equal(boardEndpoint(url.replace(".co/", ".co.attacker.org/")), null);
  const fields = ["Why this role?", "I identify my ethnicity as"].map(
    (text, i) => ({ text, id: String(i), type: "textarea", required: true }),
  );
  const html =
    '<input name="resume"><input name="email"><input name="urls[GitHub]"><input type="hidden" value="' +
    JSON.stringify({ fields }).replaceAll('"', "&quot;") +
    '" name="cards[1][baseTemplate]">';
  const questions = leverQuestions(html);
  assert.deepEqual(
    questions.map((q) => q.question),
    ["Why this role?", "GitHub URL"],
  );
  assert.equal(
    mergeQuestions([], questions, [{ url: "https://github.com/test" }])[1]
      .answer,
    "https://github.com/test",
  );
  const q = {
    question:
      "Are you legally authorized to work in the United States without current or future sponsorship?",
    choices: ["Yes", "No"],
  };
  const incomplete = setAnswer(setAnswer([], authorized, "Yes"), now, "No");
  assert.equal(suggestedAnswer(q, incomplete, []), "");
  assert.equal(
    suggestedAnswer(q, setAnswer(incomplete, future, "No"), []),
    "Yes",
  );
  assert.equal(
    suggestedAnswer(q, setAnswer(incomplete, future, "Yes"), []),
    "No",
  );
  assert.equal(
    suggestedAnswer(
      { ...q, question: q.question + " Also certify citizenship" },
      incomplete,
      [],
    ),
    "",
  );
  assert.equal(
    suggestedAnswer(
      {
        question: "Which of the following technologies have you used?",
        multiple: true,
        choices: ["SQL", "Java", "JavaScript"],
      },
      [],
      [],
      ["JavaScript", "SQL"],
    ),
    "SQL\nJavaScript",
  );
});

import { contactDraft, progress } from "../lib/screening.ts";
test("contact details are editable draft copies and ambiguous names need review", () => {
  const p = {
    full_name: "Example Q Person",
    phone: "",
    email: "example@example.com",
  };
  const forms = contactDraft(
    p,
    "https://job-boards.greenhouse.io/example/jobs/1",
  );
  assert.deepEqual(progress(forms), { total: 4, filled: 1, required: 2 });
  const lever = contactDraft(p, "https://jobs.lever.co/example/1");
  assert.equal(lever[0].answer, p.full_name);
  lever[0].answer = "Edited";
  assert.equal(p.full_name, "Example Q Person");
  assert.deepEqual(progress(lever), { total: 3, filled: 2, required: 0 });
});

import { stripHtml } from "../lib/jobFeeds.ts";
test("Greenhouse website maps to a portfolio and encoded job markup is stripped", () => {
  const q = { id: "website", question: "Website", answer: "" };
  const links = [{ url: "https://github.com/demo" }];
  assert.equal(suggestedAnswer(q, [], links), "");
  assert.equal(suggestedAnswer(q, [], [...links, {url:"https://demo.example"}]), "https://demo.example");
  assert.equal(stripHtml("&lt;p&gt;Cloud &amp; <strong>data</strong>&lt;/p&gt;"), "Cloud & data");
});
