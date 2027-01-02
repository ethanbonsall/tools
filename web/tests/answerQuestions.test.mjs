import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAnswerPrompt,
  filterAnswerableQuestions,
  validateAiAnswers,
} from "../lib/answerQuestions.ts";

test("filterAnswerableQuestions strips sensitive prompts and deduplicates IDs", () => {
  const input = [
    { id: "q1", question: "Briefly tell us about yourself.", answer: "" },
    { id: "q1", question: "Duplicate id", answer: "" },
    { id: "eeo", question: "What is your gender identity?", answer: "" },
    { id: "consent", question: "I agree to the privacy policy", answer: "" },
    {
      id: "stack",
      question: "Which part of the tech stack?",
      answer: "",
      choices: ["Front-end", "Back-end", "Full-stack"],
      multiple: true,
    },
  ];
  const out = filterAnswerableQuestions(input);
  assert.deepEqual(
    out.map((q) => q.id),
    ["q1", "stack"],
  );
});

test("validateAiAnswers enforces exact choices, multi-select subsets, and known IDs", () => {
  const questions = [
    { id: "essay", question: "Tell us about yourself.", answer: "" },
    {
      id: "gpa",
      question: "GPA?",
      answer: "",
      choices: ["3.7 - 4.0", "3.3 - 3.69"],
    },
    {
      id: "stack",
      question: "Stack?",
      answer: "",
      choices: ["Front-end", "Back-end", "Full-stack"],
      multiple: true,
    },
  ];
  const validated = validateAiAnswers(
    [
      { id: "essay", answer: "I build reliable web applications." },
      { id: "gpa", answer: "3.7 - 4.0" },
      { id: "stack", answer: "- Back-end\n- Invented\n- Full-stack" },
      { id: "unknown", answer: "ignored" },
      { id: "essay", answer: "duplicate ignored" },
    ],
    questions,
  );
  assert.deepEqual(validated, [
    {
      id: "essay",
      question: "Tell us about yourself.",
      answer: "I build reliable web applications.",
    },
    { id: "gpa", question: "GPA?", answer: "3.7 - 4.0" },
    { id: "stack", question: "Stack?", answer: "Back-end\nFull-stack" },
  ]);

  assert.deepEqual(
    validateAiAnswers([{ id: "gpa", answer: "4.5" }], questions),
    [],
  );
});

test("buildAnswerPrompt grounds strictly on profile facts and omits sensitive Q&A", () => {
  const prompt = buildAnswerPrompt({
    company: "Veeva",
    role: "Associate Software Engineer",
    description: "Build software in Java and TypeScript.",
    profile: {
      user_id: "u1",
      full_name: "Alex",
      email: "alex@example.org",
      phone: "",
      location: "Raleigh, NC, USA",
      headline: "CS Senior",
      summary: "Full-stack builder",
      links: [],
      experiences: [],
      projects: [],
      education: [],
      skills: [{ id: "s1", category: "Langs", items: ["Java", "TypeScript"] }],
      certifications: [{ name: "Cloud Basics", issuer: "Demo", date: "2025" }],
      qa_defaults: [
        { id: "qa1", question: "Why CS?", answer: "Love building tools." },
        {
          id: "qa3",
          question: "Are you Hispanic/Latino?",
          answer: "SHOULD_NOT_APPEAR",
        },
        { id: "qa2", question: "Race", answer: "SHOULD_NOT_APPEAR" },
      ],
      targeting: {
        targetTitles: ["Data Engineer"],
        locations: [],
        remotePreference: "any",
        salaryMin: null,
        excludedCompanies: [],
        excludedKeywords: [],
        boards: [],
      },
    },
    questions: [
      { id: "q1", question: "Briefly tell us about yourself.", answer: "" },
    ],
  });
  assert.match(prompt, /Cloud Basics/);
  assert.match(prompt, /Data Engineer/);
  assert.match(prompt, /Full-stack builder/);
  assert.match(prompt, /Love building tools/);
  assert.doesNotMatch(prompt, /SHOULD_NOT_APPEAR/);
  assert.match(prompt, /STRICT GROUNDING RULE/);
  assert.match(prompt, /BE HELPFUL & PROACTIVE FOR REVIEW/);
  assert.match(prompt, /Prior employment/);
  assert.match(prompt, /Today's date is \d{4}-\d{2}-\d{2}/);
});
