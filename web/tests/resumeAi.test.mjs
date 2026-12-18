import test from "node:test";
import assert from "node:assert/strict";
import { resumeKey, tailoringFacts } from "../lib/resumeAi.ts";

test("AI access requires both an explicit account and a key", () => {
  process.env.GEMINI_API_KEY = "fixture";
  delete process.env.GEMINI_ALLOWED_USER_IDS;
  assert.equal(resumeKey("first"), undefined);
  process.env.GEMINI_ALLOWED_USER_IDS = "first, second";
  assert.equal(resumeKey("second"), "fixture");
  assert.equal(resumeKey("sec"), undefined);
  delete process.env.GEMINI_API_KEY;
  assert.equal(resumeKey("first"), undefined);
});

test("tailoring only includes the relevant profile fields", () => {
  const facts = tailoringFacts({
    email: "private",
    links: ["private"],
    qa_defaults: ["private"],
    experiences: [{ company: "private", role: "Engineer", tools: ["Python"] }],
    projects: [{ url: "private", bullets: ["Built a dashboard"] }],
  });
  assert.doesNotMatch(JSON.stringify(facts), /private/);
  assert.deepEqual(facts.experiences[0].tools, ["Python"]);
  assert.deepEqual(facts.projects[0].bullets, ["Built a dashboard"]);
});

import { resumeMode } from "../lib/resumeAi.ts";
import {
  prioritiesFor,
  publicJobPrompt,
  outputSchema,
  validatedDraft,
} from "../lib/resumeSchema.ts";
import { buildTailoredResume, emptyProfile } from "../lib/career.ts";

test("Gemini defaults to public job text only and filters model output", () => {
  process.env.GEMINI_ALLOWED_USER_IDS = "first";
  process.env.GEMINI_API_KEY = "fixture";
  delete process.env.GEMINI_RESUME_MODE;
  assert.equal(resumeMode("second"), "off");
  assert.equal(resumeMode("first"), "posting");
  const text = "Python SQL";
  assert.ok(publicJobPrompt(text).includes(text));
  assert.throws(() => publicJobPrompt("contact job@example.org"));
  assert.throws(() => prioritiesFor({ priorities: ["invented"] }, text));
  assert.throws(() =>
    prioritiesFor({ priorities: ["SQL"], private: "extra" }, text),
  );
  const priorities = prioritiesFor({ priorities: ["SQL"] }, text);
  const profile = emptyProfile("first");
  profile.projects = [
    {
      id: "p",
      name: "Project",
      tools: [],
      bullets: ["Built Python", "Used SQL"],
    },
  ];
  const ranked = buildTailoredResume(
    { role: "Engineer", company: "Example", description: text },
    profile,
    { priorities },
  );
  assert.equal(ranked.projects[0].bullets[0], "Used SQL");
  process.env.GEMINI_RESUME_MODE = "profile";
  assert.equal(resumeMode("first"), "profile");
  assert.equal(outputSchema("posting").additionalProperties, false);
  assert.equal(outputSchema("profile").additionalProperties, false);
});

test("structured drafts reject unknown sources, repeated roles, stray fields and unsupported metrics", () => {
  const profile = {
    summary: "",
    experiences: [{ id: "a", tools: [], bullets: ["Saved 25%"] }],
    projects: [],
  };
  const exp = { sourceId: "a", bullets: ["Cut costs by 25%"] };
  const draft = { summary: "", experiences: [exp], projects: [] };
  assert.deepEqual(validatedDraft(draft, profile), draft);
  for (const entries of [
    [exp, exp],
    [{ ...exp, sourceId: "b" }],
    [{ ...exp, bullets: ["Saved 80%"] }],
    [{ ...exp, company: "unknown" }],
  ]) {
    assert.throws(() =>
      validatedDraft({ ...draft, experiences: entries }, profile),
    );
  }
});
