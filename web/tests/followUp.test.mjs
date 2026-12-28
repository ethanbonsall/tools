import { test } from "node:test";
import assert from "node:assert/strict";
import { followUpDays } from "../lib/applicationTiming.ts";
import { followUpDraft, composeLink, contactAddress } from "../lib/followUp.ts";
const now = Date.UTC(2026, 10, 21, 12);
const ago = (days) => new Date(now - days * 86400000).toISOString();
const app = {
  company: "Acme & Co",
  role: "C++ Engineer",
  source: "Gmail",
  applied_at: ago(8),
  status: "Applied",
};
test("one follow-up per quiet period without changing the silence clock", () => {
  assert.equal(followUpDays(app, now), 8);
  assert.equal(followUpDays({ ...app, last_email_at: ago(6) }, now), 0);
  assert.equal(followUpDays({ ...app, last_activity_at: ago(7) }, now), 7);
  const sent = {
    ...app,
    stage_history: [{ note: "Follow-up sent", stage: "Applied", at: ago(7) }],
  };
  assert.equal(followUpDays(sent, now), 0);
  assert.equal(
    followUpDays({ ...sent, last_email_at: ago(6) }, now + 86400000),
    7,
  );
  for (const status of [
    "Saved",
    "Ready",
    "Accepted",
    "Rejected",
    "Offer",
    "No response",
    "Withdrawn",
    "Position closed",
  ])
    assert.equal(followUpDays({ ...app, status }, now), 0);
  assert.equal(followUpDays({ ...app, source: "Return offer" }, now), 0);
});
test("drafts reference the correct stage without claiming a completed assessment or interview", () => {
  const base = followUpDraft(app, "Alex Rivera");
  assert.match(base.body, /November 13/);
  assert.match(base.body, /Alex Rivera$/);
  const interview = followUpDraft({ ...app, status: "Interview" }, "");
  assert.match(interview.body, /interview process/);
  const assessment = followUpDraft({ ...app, status: "Assessment" }, "");
  assert.match(assessment.body, /assessment stage/);
  assert.doesNotMatch(assessment.body, /completed/);
});
test("compose link has no send action, accepts one recipient and encodes text", () => {
  for (const value of [
    "no-reply@example.com",
    "do.not.reply@example.com",
    "x@a.com,b@a.com",
    "a@b.co\r\nbcc:a@b.co",
    "not an email",
  ])
    assert.equal(contactAddress(value), "");
  const { subject, body } = followUpDraft(app, "Alex");
  const link = new URL(composeLink("jobs+team@example.com", subject, body));
  assert.equal(link.origin, "https://mail.google.com");
  assert.equal(link.searchParams.get("su"), subject);
  assert.equal(link.searchParams.get("body"), body);
  assert.equal(link.searchParams.get("to"), "jobs+team@example.com");
  assert.equal(link.searchParams.has("send"), false);
  assert.equal(composeLink("noreply@company.com", subject, body), null);
  assert.equal(
    new URL(composeLink("", subject, body)).searchParams.has("to"),
    false,
  );
});

import { readFileSync } from "node:fs";
import vm from "node:vm";
import {
  emptyProfile,
  buildTailoredResume,
  refreshResume,
} from "../lib/career.ts";
test("refresh prepared resumes using only the owner's selected bank overrides", () => {
  const p = emptyProfile();
  p.experiences = [
    {
      id: "1",
      company: "Example",
      role: "Software Engineer Intern",
      tools: [],
      bullets: [],
    },
  ];
  p.projects = [
    {
      id: "2",
      name: "Homebase",
      tools: [],
      bullets: ["Automated daily job discovery"],
    },
  ];
  p.education = [{ id: "3", gpa: "3.8" }];
  const job = { company: "Example", role: "Data Scientist" };
  const original = buildTailoredResume(job, p);
  assert.equal(original.experiences[0].role, "Software Engineer Intern");
  p.experiences[0].dataScienceTitle = "Data Science Intern";
  p.projects[0] = {
    ...p.projects[0],
    preserveResumeBullets: true,
    bullets: ["Job application tracking"],
  };
  p.education = [{ id: "3", gpa: "3.7" }];
  const updated = refreshResume(original, p);
  assert.equal(updated.experiences[0].role, "Data Science Intern");
  assert.equal(updated.education[0].gpa, "3.7");
  assert.deepEqual(updated.projects[0].bullets, ["Job application tracking"]);
  assert.equal(refreshResume(updated, p), updated);
  assert.equal(
    buildTailoredResume({ ...job, role: "Software Engineer" }, p).experiences[0]
      .role,
    "Software Engineer Intern",
  );
  assert.equal(
    buildTailoredResume({ ...job, role: "Data Science Associate" }, p)
      .experiences[0].role,
    "Data Science Intern",
  );
});
test("Gmail only creates one draft in the matching Jobs thread", () => {
  const props = new Map([["key", "test"]]),
    drafts = [];
  const item = { message: "aa", thread: "bb", body: "Checking in" };
  const msg = {
    id: "aa",
    threadId: "bb",
    internalDate: Date.now() - 8 * 86400000,
    labelIds: ["jobs"],
    payload: {
      headers: [
        { name: "From", value: "Recruiter <jobs@example.com>" },
        { name: "Message-ID", value: "<abc@example.com>" },
        { name: "Subject", value: "Application" },
      ],
    },
  };
  const ctx = vm.createContext({
    LockService: {
      getUserLock: () => ({ tryLock: () => true, releaseLock() {} }),
    },
    PropertiesService: {
      getUserProperties: () => ({
        getProperty: (k) => props.get(k),
        setProperty: (k, v) => props.set(k, v),
      }),
    },
    UrlFetchApp: {
      fetch: () => ({
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify([item]),
      }),
    },
    jobsLabel: () => "jobs",
    Gmail: {
      Users: {
        getProfile: () => ({ emailAddress: "me@example.com" }),
        Threads: { get: () => ({ messages: [msg] }) },
        Drafts: { create: (d) => drafts.push(d) },
      },
    },
    Utilities: {
      Charset: { UTF_8: "utf8" },
      base64Encode: (x) => Buffer.from(x).toString("base64"),
      base64EncodeWebSafe: (x) => Buffer.from(x).toString("base64url"),
    },
  });
  vm.runInContext(readFileSync("public/jobs/FollowUps.gs", "utf8"), ctx);
  for (const change of [
    { id: "cc" },
    { labelIds: [] },
    { labelIds: ["jobs", "SENT"] },
    { labelIds: ["jobs", "DRAFT"] },
    { internalDate: Date.now() },
  ])
    assert.equal(
      ctx.followUpReply_(
        item,
        [{ ...msg, ...change }],
        "jobs",
        "me@example.com",
      ),
      null,
    );
  assert.equal(ctx.followUpAddress_("no-reply@example.com"), "");
  assert.equal(ctx.syncFollowUps(), 1);
  assert.equal(ctx.syncFollowUps(), 0);
  assert.equal(drafts[0].message.threadId, "bb");
  assert.match(
    Buffer.from(drafts[0].message.raw, "base64url").toString(),
    /In-Reply-To: <abc@example.com>/,
  );
});
