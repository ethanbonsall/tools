import { test } from "node:test";
import assert from "node:assert/strict";
import { shortlist, DAY } from "../lib/dailyDiscovery.ts";
import { parseRepo } from "../lib/jobFeeds.ts";
const now = Date.parse("2026-12-18T12:00:00Z");
const prefs = {
  started: new Date(now).toISOString(),
  region: "us",
  focus: "both",
  targeting: { locations: ["Chicago"], salaryMin: 85000 },
  skills: [{ items: ["Python", "SQL"] }],
  recent: [],
  existing: [],
};
const job = (id, patch = {}) => ({
  company: "Company " + id,
  externalId: String(id),
  role: "Software Engineer I",
  source: "Greenhouse",
  location: "Seattle, WA",
  url: "https://jobs.example.org/" + id,
  description: "",
  postedAt: new Date(now - 10000).toISOString(),
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: "USD",
  ...patch,
});
test("daily shortlist enforces publication, location, experience and pay filters", () => {
  const rejected = [
    { postedAt: new Date(now - 3 * DAY).toISOString() },
    { postedAt: "" },
    { postedAt: new Date(now + 1).toISOString() },
    { salaryMax: 84999, location: "Raleigh, NC" },
    { salaryMax: 114999, location: "Seattle, WA" },
    { location: "Toronto, Canada" },
    { location: "Remote in UK" },
    { role: "Senior Software Engineer I" },
    { role: "New grad Data Analyst Intern" },
    {
      role: "Software Engineer I",
      description: "3+ years of professional experience",
    },
    { description: "PhD required" },
    { url: "javascript:alert(1)" },
    { role: "Junior Accountant" },
  ];
  assert.deepEqual(
    shortlist(
      rejected.map((p, i) => job(i, p)),
      prefs,
    ),
    [],
  );
  const results = shortlist(
    [
      job(1),
      job(2, {
        role: "Associate Data Engineer",
        location: "Chicago, IL",
        description: "Python and SQL. 0-2 years experience.",
      }),
      job(3, {
        role: "Junior Machine Learning Engineer",
        location: "Remote in USA",
      }),
    ],
    prefs,
  );
  assert.deepEqual(
    results.map((j) => j.externalId),
    ["2", "1", "3"],
  );
  assert.ok(results.every((j) => j.fitScore === 0));
});
test("retain every candidate, ignore prior pipeline and recent shortlist, merge duplicate postings", () => {
  const jobs = Array.from({ length: 18 }, (_, i) =>
    job(i, { description: "Python" }),
  );
  const copy = job(50, {
    description: "Python",
    url: jobs[0].url + "?utm_source=foo",
  });
  const results = shortlist(
    [copy, ...jobs, job(21, { description: "Python", company: "Company 1" })],
    { ...prefs, existing: [jobs[0]], recent: [jobs[1]] },
  );
  assert.equal(results.length, 16);
  assert.equal(
    results.some((j) => ["0", "1", "50", "21"].includes(j.externalId)),
    false,
  );
});
test("repo feed ignores closed, invisible and undated jobs, uses original publication timestamp", () => {
  const row = {
    active: true,
    id: "posting",
    company_name: "Example",
    title: "Data Analyst",
    date_posted: now / 1000 - 1,
    locations: ["Chicago, IL"],
    url: "https://example.com/job",
  };
  const jobs = parseRepo(
    [
      row,
      { ...row, active: false },
      { ...row, is_visible: false },
      { ...row, date_posted: undefined, date_updated: now / 1000 },
    ],
    "Simplify",
    now - DAY,
  );
  assert.equal(shortlist(jobs, prefs).length, 1);
});

import { employerGuard } from "../lib/dailyDiscovery.ts";
test("account-specific blocks apply to subsidiaries, URLs, and descriptions before ranking", () => {
  const employerBlocks = ["Example Partners", "Sample Brokerage", "XYZ"];
  const blocked = employerGuard(employerBlocks);
  for (const patch of [
    { company: "Example-Partners LLC" },
    { url: "https://jobs.lever.co/samplebrokerage/1" },
    { company: "Confidential" },
    { description: "A subsidiary of XYZ." },
  ]) {
    assert.equal(blocked(job(1, patch)), true);
    assert.equal(
      shortlist([job(1, patch)], { ...prefs, employerBlocks }).length,
      0,
    );
  }
  assert.equal(blocked(job(1)), false);
  assert.equal(
    employerGuard([])(job(1, { company: "Example Partners" })),
    false,
  );
});

import {
  compareJobs,
  experienceEvidence,
  verifiedEntry,
} from "../lib/jobFit.ts";
import { suggestApplication, statusFromSubject } from "../lib/mailMatch.ts";

test("exclude Palantir even from aggregates, mid-level roles and conflicting minimums before AI", () => {
  for (const patch of [
    { company: "Palantir Technologies" },
    { url: "https://jobs.lever.co/palantir/aaa" },
    { role: "Software Engineer II" },
    { role: "Mid-level Data Scientist" },
    { role: "SDE 3" },
    { description: "Minimum of three years developing software" },
    { description: "3–5 years in production" },
  ]) {
    assert.equal(
      shortlist([job(42, { source: "Simplify", ...patch })], prefs).length,
      0,
    );
  }
  assert.equal(
    verifiedEntry(job(1, { role: "Engineer II" }), "Engineer I"),
    false,
  );
  assert.equal(
    verifiedEntry(job(1, { description: "12 years" }), "2 years"),
    false,
  );
});
test("Gemini sees all qualifications but no screening, links or contact fields and returns only verified fits", async (t) => {
  const profile = {
    headline: "Builder",
    summary: "Summary",
    full_name: "PRIVATE",
    email: "PRIVATE",
    qa_defaults: [{ answer: "PRIVATE" }],
    experiences: [
      { role: "Engineer" },
      { kind: "leadership", role: "President" },
    ],
    projects: [{ name: "Tool", url: "PRIVATE" }],
    skills: [{ items: ["SQL"] }],
    education: [{ school: "College" }],
    certifications: [{ name: "Cert" }],
  };
  const bank = experienceEvidence(profile);
  assert.equal(bank.experiences.length, 2);
  const matches = [
    {},
    { entryLevel: false },
    { minimumYears: 3 },
    { eligible: false },
    { score: 69 },
    { score: 101 },
    { practicalRequirementMissing: true },
    { graduation: "incompatible" },
    { support: 9999 },
    { graduation: "uncertain", score: 99 },
    { fullTime: false },
    { evidence: "New grad" },
  ];
  const jobs = matches.map((_, i) => ({
    ...job(i),
    description: "Build with SQL",
    fitReasons: [],
  }));
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const prompt = JSON.parse(options.body).contents[0].parts[0].text;
    assert.doesNotMatch(prompt, /PRIVATE/);
    for (const field of [
      "President",
      "Engineer",
      "Tool",
      "SQL",
      "College",
      "Cert",
      "Build with SQL",
    ])
      assert.ok(prompt.includes(field));
    const rows = matches.map((patch, index) => ({
      index,
      entryLevel: true,
      minimumYears: 0,
      eligible: true,
      score: 87,
      fullTime: true,
      evidence: "Engineer I",
      support: 1,
      demonstrated: "Led a team",
      listedOnly: "SQL",
      gap: "Production experience",
      practicalRequirementMissing: false,
      graduation: "compatible",
      ...patch,
    }));
    return Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify(rows) }] } }],
    });
  });
  const result = await compareJobs(profile, jobs, "test", 1000);
  assert.deepEqual(
    result.map((j) => [j.externalId, j.fitScore, j.fitMethod]),
    [
      ["0", 87, "gemini"],
      ["9", 84, "gemini"],
    ],
  );
});
test("review suggests an existing application and refuses ambiguous matches", () => {
  const item = {
    subject: "Widget application declined",
    company: "Widget",
    role: "SWE",
  };
  const one = {
    id: 11,
    company: "Widget, Inc.",
    role: "Software Engineer - New Grad 2027",
  };
  assert.equal(suggestApplication(item, [one]), 11);
  assert.equal(
    suggestApplication({ ...item, company: "", role: "" }, [one]),
    11,
  );
  assert.equal(suggestApplication(item, [one, { ...one, id: 12 }]), null);
  assert.equal(statusFromSubject(item.subject, "Applied"), "Rejected");
});

import { samePostingTitle } from "../lib/dailyDiscovery.ts";
test("Simplify subtitles confirm a feed title, but cannot substitute an unrelated role", () => {
  const listing = {
    role: "Software Development Engineer – Early Career",
    subtitles: ["AWS Data Services"],
  };
  assert.ok(
    samePostingTitle(
      "Software Engineer Early Career - AWS Data Services",
      listing,
    ),
  );
  assert.ok(
    !samePostingTitle("Software Engineer Early Career - Other Team", listing),
  );
  const [j] = shortlist(
    [
      job(1, {
        location: "Raleigh, NC",
        description: "Target Range $80,000.00 /Yr. - $90,000.00 /Yr",
      }),
    ],
    prefs,
  );
  assert.equal(j.salaryMax, 90000);
});

import { effectiveMinSalary } from "../lib/colSalary.mjs";
test("COL salary floor never drops below $85k in Raleigh or lower-COL cities and scales up in higher-COL cities", () => {
  assert.equal(effectiveMinSalary("Raleigh, NC", null), 85000);
  assert.equal(effectiveMinSalary("Raleigh, NC", 70000), 85000);
  assert.equal(effectiveMinSalary("Remote in USA", 70000), 85000);
  assert.equal(effectiveMinSalary("Pittsburgh, PA", 85000), 85000);
  assert.equal(effectiveMinSalary("Raleigh, NC", 100000), 100000);
  assert.ok(effectiveMinSalary("Chicago, IL", 85000) > 85000);
  assert.ok(
    effectiveMinSalary("Seattle, WA", 85000) >
      effectiveMinSalary("Chicago, IL", 85000),
  );
  assert.ok(
    effectiveMinSalary("New York, NY", 85000) >
      effectiveMinSalary("Seattle, WA", 85000),
  );
  assert.ok(
    effectiveMinSalary("San Francisco, CA", 85000) >
      effectiveMinSalary("New York, NY", 85000),
  );
  // Multi-location role available in Raleigh should use Raleigh's $85k floor.
  assert.equal(
    effectiveMinSalary("San Francisco, CA · Raleigh, NC", 85000),
    85000,
  );
  // Shortlist enforces the COL floor even if a profile still holds a lower salaryMin.
  const lowPrefs = { ...prefs, targeting: { ...prefs.targeting, salaryMin: 60000 } };
  assert.equal(
    shortlist([job(1, { location: "San Francisco, CA", salaryMax: 120000 })], lowPrefs)
      .length,
    0,
  );
  assert.equal(
    shortlist([job(2, { location: "San Francisco, CA", salaryMax: 140000 })], lowPrefs)
      .length,
    1,
  );
  assert.equal(
    shortlist([job(3, { location: "Raleigh, NC", salaryMax: 85000 })], lowPrefs)
      .length,
    1,
  );
  assert.equal(
    shortlist([job(4, { location: "Pittsburgh, PA", salaryMax: 84000 })], lowPrefs)
      .length,
    0,
  );
  // Undisclosed salaries are still retained.
  assert.equal(
    shortlist([job(5, { location: "New York, NY", salaryMax: null })], lowPrefs)
      .length,
    1,
  );
  // Arlington, TX must not be treated as Arlington, VA.
  assert.equal(effectiveMinSalary("Arlington, TX", 85000), 85000);
  assert.ok(effectiveMinSalary("Arlington, VA", 85000) > 100000);
});

import { mergeOpenings } from "../lib/dailyDiscovery.ts";
import { isDefenseJob } from "../lib/defenseFilter.mjs";
test("defense contractors, cleared roles, and military programs are excluded without blocking normal tech roles", () => {
  const blocked = [
    job(1, { company: "SEACORP", role: "Software Engineer - Data Platforms" }),
    job(2, { company: "Lockheed Martin" }),
    job(3, { company: "Northrop Grumman" }),
    job(4, { company: "Anduril Industries" }),
    job(5, { company: "L3Harris" }),
    job(6, { company: "Booz Allen Hamilton" }),
    job(7, { company: "Leidos" }),
    job(8, { company: "RTX" }),
    job(9, { company: "SAIC" }),
    job(10, { company: "Acme Munitions" }),
    job(11, {
      company: "Example Tech",
      description: "Must be able to obtain a Secret clearance.",
    }),
    job(12, {
      company: "Example Tech",
      description: "Work on the SWFTS program supporting U.S. Navy fleet operations.",
    }),
    job(13, {
      company: "Example Tech",
      description: "Example Tech is a leading defense contractor delivering radar software.",
    }),
    job(14, {
      company: "Example Tech",
      description: "Active TS/SCI clearance required.",
    }),
  ];
  assert.deepEqual(shortlist(blocked, prefs), []);
  // Existing queued defense jobs are also hidden by mergeOpenings.
  assert.deepEqual(
    mergeOpenings(
      blocked.map((j) => ({ ...j, fitScore: 95, excluded: false })),
      [],
      now,
    ),
    [],
  );
  // Normal tech/fintech/security roles and standard veteran/compliance footers must NOT be blocked.
  const allowed = [
    job(20, {
      company: "Stripe",
      description:
        "Build payment APIs with defense in depth and Dodd-Frank compliance. No security clearance required.",
    }),
    job(21, {
      company: "Cloudflare",
      description:
        "Improve cyber defense. We proudly hire veterans from the U.S. Army, U.S. Navy, U.S. Air Force, and Marine Corps.",
    }),
    job(22, {
      company: "Datadog",
      description:
        "Trusted by customers across finance, healthcare, and defense industries, with FedRAMP and DoD IL5 compliance. Team includes alumni from Lockheed Martin.",
    }),
    job(23, {
      company: "Notion",
      description:
        "Own tactical execution for our docs platform and handle data classified as PII. Security clearance: N/A.",
    }),
    job(24, {
      company: "Acme Defense Tech",
      role: "Cleared Data Engineer",
      description: "Build cloud pipelines. No security clearance required.",
    }),
  ];
  assert.equal(shortlist(allowed, prefs).length, 5);
  for (const j of allowed) assert.equal(isDefenseJob(j), false);
});

import { skillCheck } from "../lib/jobFit.ts";
test("practical experience must be demonstrated and listed skills come only from the bank", () => {
  const required =
    "Working knowledge of Java, with practical experience developing, testing, or maintaining Java applications";
  assert.equal(
    skillCheck(required, "JavaScript and Python", ["Java"]).unsupported,
    true,
  );
  assert.equal(
    skillCheck(required, "A Java service", ["Java"]).unsupported,
    false,
  );
  assert.deepEqual(
    skillCheck("Java, Power BI, Kotlin, JUnit", "Built Power BI dashboards", [
      "Java",
      "Power BI",
      "SQL",
    ]).listed,
    ["Java"],
  );
});

import { supportedReasons } from "../lib/jobEvidence.ts";
test("only saved bank facts appear as demonstrated experience, including for older scans", () => {
  const profile = {
    experiences: [
      {
        role: "Intern",
        id: "a",
        bullets: ["Built batch pipelines with Python."],
      },
    ],
    projects: [],
    education: [],
  };
  const job = {
    role: "Engineer",
    description: "Build streaming pipelines in Python",
    fitReasons: ["Built streaming pipelines", "Gap · Kafka"],
  };
  for (const entry of [job, { ...job, evidenceId: "a" }])
    assert.deepEqual(supportedReasons(entry, profile), [
      "Intern · Built batch pipelines with Python.",
      "Gap · Kafka",
    ]);
});

test("preserve civilian work, distinguish ATS tenants and ignore job title slugs", () => {
  for (const company of ["Fairwinds Technologies", "MIT Lincoln Laboratory", "GA-ASI", "rocketlab"])
    assert.ok(isDefenseJob({company}));
  assert.ok(isDefenseJob({url: "https://jobs.lever.co/lockheed-martin/1234"}));
  assert.ok(isDefenseJob({description: "No relocation. Must obtain security clearance."}));
  assert.equal(isDefenseJob({
    company: "Fairwinds Credit Union", role: "Developer - no top secret clearance required",
    url: "https://jobs.example.com/graphics-rtx-driver", description: "Maintain Aegis web services.",
  }), false);
});

test("remote and multi-zone salaries use eligible pay, not a bonus or the first pay zone", () => {
  assert.equal(effectiveMinSalary("Raleigh", 85400), 85400);
  for (const patch of [
    { location: "San Francisco, CA", remoteType: "Remote", salaryMax: 90000 },
    { location: "Remote US (New York, NY)", salaryMax: 90000 },
    { location: "Seattle, WA or Raleigh, NC", salaryMax: 90000 },
    { description: "Signing bonus: $25,000-$40,000" },
    { description: "Base salary $65k–$70k. Seattle base salary $100k–$130k." },
  ]) assert.equal(shortlist([job(8, patch)], prefs).length, 1);
  assert.equal(shortlist([job(8, {description: "Base salary $65k–$70k."})], prefs).length, 0);
});
