import { test } from "node:test";
import assert from "node:assert/strict";
import {
  followUpDays,
} from "../lib/applicationTiming.ts";
import {
  followUpDraft,
  composeLink,
  contactAddress,
  linkedinOutreachLinks,
} from "../lib/followUp.ts";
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
test("resume dates follow employment changes and keep graduation in the bank only", () => {
  const p = emptyProfile();
  p.education = [{ id: "school", gradDate: "May 2027" }];
  p.experiences = [{ id: "lab", role: "Assistant", company: "Lab", startDate: "August 2026", current: true, tools: [], bullets: [] }];
  const draft = buildTailoredResume({company: "Example", role: "Engineer"}, p);
  assert.equal(draft.education[0].gradDate, "");
  const legacy = {...draft, education: p.education};
  p.experiences[0].current = false;
  p.experiences[0].endDate = "December 2026";
  const updated = refreshResume(legacy, p);
  assert.equal(updated.experiences[0].dates, "August 2026 – December 2026");
  assert.equal(updated.education[0].gradDate, "");
  assert.equal(p.education[0].gradDate, "May 2027");
  assert.equal(refreshResume(updated, p), updated);
});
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
  for (const dataRole of [
    "Data Analyst",
    "Junior Data Analytics Engineer",
    "Data Engineer",
    "Machine Learning Engineer",
    "Business Intelligence Analyst",
  ]) {
    assert.equal(
      buildTailoredResume({ ...job, role: dataRole }, p).experiences[0].role,
      "Data Science Intern",
    );
  }
});
test("Gmail only creates one draft in the matching Jobs thread", () => {
  const props = new Map([["key", "test"]]),
    drafts = [];
  const item = {
    company: "Acme",
    role: "Software Engineer",
    message: "aa",
    thread: "bb",
    body: "Checking in",
  };
  const msg = {
    id: "aa",
    threadId: "bb",
    internalDate: Date.now() - 8 * 86400000,
    labelIds: ["jobs"],
    payload: {
      headers: [
        { name: "From", value: "Recruiter <lee@acme.com>" },
        { name: "Message-ID", value: "<abc@example.com>" },
        { name: "Subject", value: "Acme Software Engineer interview" },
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
        Messages: { list: () => ({ messages: [] }), get: () => msg },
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
  ctx.checkFollowUps();
  assert.equal(drafts.length, 0);
  assert.equal(props.size, 1);
  assert.equal(ctx.syncFollowUps(), 1);
  assert.equal(ctx.syncFollowUps(), 0);
  assert.equal(drafts[0].message.threadId, "bb");
  assert.match(
    Buffer.from(drafts[0].message.raw, "base64url").toString(),
    /In-Reply-To: <abc@example.com>/,
  );
});

test("no-reply lookup selects a single matching recruiter or public careers contact, without forwarding", () => {
  const item = {
    company: "Acme",
    role: "Software Engineer",
    message: "aa",
    thread: "bb",
    body: "Following up",
  };
  const make = (from, id, subject) => ({
    id,
    threadId: "bb",
    internalDate: Date.now() - 9 * 86400000,
    labelIds: ["jobs"],
    payload: {
      headers: [
        { name: "From", value: from },
        { name: "Subject", value: subject },
        { name: "Message-ID", value: "<msg@acme.com>" },
      ],
    },
  });
  const last = make("noreply@acme.com", "aa", "Application received");
  const recruiter = make(
    "Recruiter <lee@acme.com>",
    "ab",
    "Acme Software Engineer interview",
  );
  const other = make(
    "Recruiter <sam@acme.com>",
    "ac",
    "Acme Software Engineer interview",
  );
  const messages = { aa: last, ab: recruiter, ac: other };
  let results = [],
    requests = [];
  const ctx = vm.createContext({
    Gmail: {
      Users: {
        Messages: {
          list: () => ({ messages: results }),
          get: (_, id) => messages[id],
        },
      },
    },
    UrlFetchApp: {
      fetch: (url, options) => {
        requests.push([url, options.followRedirects]);
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            "<h1>Careers</h1> Questions? Contact recruiting@acme.com",
        };
      },
    },
    Utilities: {
      Charset: { UTF_8: "utf8" },
      base64Encode: (x) => Buffer.from(x).toString("base64"),
      base64EncodeWebSafe: (x) => Buffer.from(x).toString("base64url"),
    },
  });
  vm.runInContext(readFileSync("public/jobs/FollowUps.gs", "utf8"), ctx);
  const find = () =>
    ctx.findRecruiter_(item, [last], "jobs", "me@personal.com");
  last.snippet = "Position: Junior AI Product Engineer";
  assert.equal(find(), "");
  last.snippet = "";
  results = [recruiter, other];
  assert.equal(find(), "");
  results = [recruiter];
  assert.equal(find(), "lee@acme.com");
  assert.equal(requests.length, 0);
  const draft = ctx.followUpReply_(
    item,
    [last],
    "jobs",
    "me@personal.com",
    find,
  );
  assert.equal(draft.message.threadId, undefined);
  const raw = Buffer.from(draft.message.raw, "base64url").toString();
  assert.match(raw, /To: lee@acme.com/);
  assert.doesNotMatch(raw, /In-Reply-To|References|noreply/);
  results = [];
  assert.equal(find(), "recruiting@acme.com");
  assert.equal(ctx.matchesOpening_("Senior Software Engineer", item), false);
  assert.equal(ctx.matchesOpening_("Software Engineer II", item), false);
  assert.equal(
    ctx.matchesOpening_("Software Engineer ID: 51278", {
      ...item,
      role: "Software Engineer (ID: 51279)",
    }),
    false,
  );
  assert.equal(
    ctx.recruitingContacts_(
      "Software Engineer recruiter Lee Jones lee@acme.com",
      item,
      true,
    )[0],
    "lee@acme.com",
  );
  assert.equal(
    ctx.recruitingContacts_(
      "Software Engineer recruiter recruiting@acme.com",
      item,
      true,
    )[0],
    "recruiting@acme.com",
  );
  assert.equal(
    ctx.recruitingContacts_(
      "Frontend Engineer recruiter Lee Jones lee@acme.com",
      item,
      true,
    ).length,
    0,
  );
  assert.deepEqual(requests, [["https://acme.com/careers", false]]);
  assert.equal(
    ctx.knownCareers_("Evio", "pharmacy solutions").domain,
    "evio.com",
  );
  assert.equal(ctx.knownCareers_("Disco", "unrelated"), null);
  for (const value of [
    "Contact jobs@acme.com for accommodations",
    "For technical support write to careers@acme.com",
    "Contact careers@unrelated.com",
    "Do not reply to recruiting@acme.com",
    "Contact support@acme.com",
    "Questions? Contact jobs@acme.com.evil.org",
    "Contact recruiter Pat at pat@acme.com",
    "Contact support@acme.com",
  ])
    assert.equal(ctx.recruitingContacts_(value, item, true).length, 0);
  assert.deepEqual(
    [...ctx.preferredContacts_(["careers@acme.com", "lee@acme.com"])],
    ["lee@acme.com"],
  );
  assert.equal(
    ctx.recruitingContacts_(
      "Application questions? Email TalentAcquisition@acme.com",
      item,
      true,
    )[0],
    "talentacquisition@acme.com",
  );
  assert.equal(ctx.employerDomain_("Acme", "acme.com.evil.com"), "");
});

test("runFollowUps_ retries transient 5xx responses with exponential backoff", () => {
  const sleeps = [];
  let calls = 0;
  const ctx = vm.createContext({
    LockService: {
      getUserLock: () => ({ tryLock: () => true, releaseLock() {} }),
    },
    PropertiesService: {
      getUserProperties: () => ({
        getProperty: (k) => (k === "key" ? "test" : undefined),
        setProperty() {},
      }),
    },
    UrlFetchApp: {
      fetch: () => {
        calls++;
        const code = calls < 3 ? 503 : 200;
        return {
          getResponseCode: () => code,
          getContentText: () => "[]",
        };
      },
    },
    jobsLabel: () => "jobs",
    Gmail: {
      Users: {
        getProfile: () => ({ emailAddress: "me@example.com" }),
      },
    },
    Utilities: {
      sleep: (ms) => sleeps.push(ms),
    },
    console: { log() {} },
  });
  vm.runInContext(readFileSync("public/jobs/FollowUps.gs", "utf8"), ctx);
  assert.equal(ctx.syncFollowUps(), 0);
  assert.equal(calls, 3);
  assert.deepEqual(sleeps, [1500, 3000]);
  calls = 0;
  sleeps.length = 0;
  ctx.UrlFetchApp.fetch = () => {
    calls++;
    return { getResponseCode: () => 503, getContentText: () => "" };
  };
  assert.throws(() => ctx.syncFollowUps(), /HTTP 503/);
  assert.equal(calls, 3);
});

test("linkedinOutreachLinks builds clean company and role searches without requisition IDs", () => {
  const links = linkedinOutreachLinks(
    "Amazon",
    "Software Development Engineer, SoC HAL (ID: 10613807)",
  );
  assert.match(links.recruiter, /linkedin\.com\/search\/results\/people/);
  assert.match(
    new URL(links.recruiter).searchParams.get("keywords"),
    /Amazon.*recruiter/i,
  );
  assert.match(
    new URL(links.hiringManager).searchParams.get("keywords"),
    /Amazon.*Software Development Engineer/i,
  );
  assert.doesNotMatch(links.hiringManager, /10613807/);
});
