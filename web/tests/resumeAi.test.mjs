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
