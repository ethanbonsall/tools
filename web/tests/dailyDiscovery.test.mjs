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
    targeting: { availableFrom: "2025-01-01" },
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
    { missingMandatory: "Doctorate in AI" },
    { gap: "Top-tier AI publications missing." },
    { missingMandatory: undefined },
    { score: 98, gap: "PhD or equivalent" },
    { score: 94, criticalTools: ["Lean-4"] },
    { criticalTools: ["NodeJS", "C#"] },
    { criticalTools: ["Java"] },
    { criticalTools: ["Java"] },
  ];
  const jobs = matches.map((_, i) => ({
    ...job(i),
    description:
      i === 13
        ? "Experience communicating research findings through publications in top-tier conferences."
        : "Build with SQL",
    fitReasons: [],
  }));
  jobs[15].description = "What we need to see: Pursuing or recently completed a PhD in deep learning (or equivalent experience).";
  jobs[17].description = "Knowledge of languages and technologies such as C#, Java, HTML, NodeJS, CSS, JSON, Angular, and JavaScript.";
  jobs[18].description = "Strong understanding of programming languages such as Java, Python, or similar.";
  jobs[19].description = jobs[18].description + " Java is mandatory.";
  jobs[16].description = "Hands-on experience with Lean-4 required.";
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const prompt = JSON.parse(options.body).contents[0].parts[0].text;
    assert.doesNotMatch(prompt, /PRIVATE/);
    assert.match(prompt, /"availableFrom":"Immediately"/);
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
      missingMandatory: "",
      criticalTools: [],
      explanation: "Related project work",
      graduation: "compatible",
      ...patch,
    }));
    return Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify(rows) }] } }],
    });
  });
  const reviews = new Map();
  const result = await compareJobs(profile, jobs, "test", 1000, reviews);
  assert.equal(reviews.size, jobs.length);
  assert.equal(reviews.get("0").reason, "pass");
  assert.equal(reviews.get("4").score, 69);
  assert.equal(reviews.get("4").reason, "score");
  assert.equal(reviews.get("4").modelScore, 69);
  assert.equal(typeof reviews.get("4").explanation, "string");
  assert.equal(reviews.get("12").reason, "required");
  assert.equal(reviews.get("13").reason, "papers");
  for (const i of [3, 6, 7, 12, 13, 15, 16])
    assert.equal(reviews.get(String(i)).score, 0);
  assert.match(reviews.get("15").note, /Doctorate/);
  assert.match(reviews.get("16").note, /Lean-4/);
  assert.deepEqual(
    result.map((j) => [j.externalId, j.fitScore, j.fitMethod]),
    [
      ["0", 87, "gemini"],
      ["9", 99, "gemini"],
      ["10", 87, "gemini"],
      ["17", 87, "gemini"],
      ["18", 87, "gemini"],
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
test("contractor identities stay out of discovery and saved queues even for civilian titles", () => {
  const blocked = [
    "SpaceX", "Space X", "Space Exploration Technologies Corp.", "Starlink",
    "Starshield", "MITRE", "The MITRE Corporation", "MITRE Engenuity",
  ].map((company, i) => job(i, { company }));
  for (const url of [
    "https://boards.greenhouse.io/spacex/jobs/9001001002",
    "https://boards-api.greenhouse.io/v1/boards/spacex/jobs/123",
    "https://careers.mitre.org/us/en/job/R117606",
    "https://mitre.wd5.myworkdayjobs.com/careers/job/123",
    "https://job-boards.greenhouse.io/embed/job_app?for=spacex&token=123",
  ]) blocked.push(job(blocked.length, { url }));
  assert.deepEqual(shortlist(blocked, prefs), []);
  const saved = blocked.map(j => ({ ...j, fitScore: 99, excluded: false }));
  const allowed = job(100, {
    company: "Acme Networks",
    description: "Use MITRE ATT&CK to monitor Starlink devices supplied by SpaceX.",
    url: "https://boards.greenhouse.io/acme/jobs/123?ref=mitre",
    fitScore: 90, excluded: false,
  });
  assert.deepEqual(mergeOpenings([...saved, allowed], [], now), [allowed]);
  assert.equal(isDefenseJob({ company: "SpaceXpress" }), false);
});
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

test("technical and mixed-level titles reach description review without accepting senior-only titles", () => {
  for (const role of [
    "UI/UX Developer",
    "Data Scientist 1, 2, Or 3",
    "Data Scientist I/II",
    "Founding Member of Technical Staff, Research Engineer, Pre-training",
    "Website Designer/Developer",
    "Junior Engineer, Product Management",
    "Junior Engineer - Products, Python",
    "Member of Technical Staff - Software Engineer, AI Policy and Strategic Initiatives",
  ])
    assert.equal(shortlist([job(1, { role })], prefs).length, 1, role);
  for (const role of [
    "Staff Software Engineer",
    "Senior Member of Technical Staff, Software Engineer",
    "Data Scientist 2 or 3",
  ])
    assert.equal(shortlist([job(1, { role })], prefs).length, 0, role);
});

test("experience ranges, company age and degree alternatives are distinct from minimums", () => {
  for (const description of [
    "0–3 years of front-end experience",
    "0 to 3 years of relevant software development experience",
    "We have spent over 15 years automating acquisition. Typically 0–3 years of professional experience.",
    "BS in Software Engineering or minimum 3 years' experience in software development.",
    "3+ years of experience preferred.",
    "0–2 years of professional experience; new and recent graduates are encouraged to apply.",
    "Minimum qualifications: PhD or master's degree",
  ])
    assert.equal(
      shortlist([job(1, { description })], prefs).length,
      1,
      description,
    );
  for (const description of [
    "0–3 years preferred. Minimum 4 years required.",
    "Required education: Doctorate",
    "Minimum Qualifications Education: Ph.D. in Computer Science",
    "3+ years of work experience",
  ])
    assert.equal(
      shortlist([job(1, { description })], prefs).length,
      0,
      description,
    );
  assert.ok(
    verifiedEntry(
      job(1, { description: "0–3 years of professional experience" }),
      "0–3 years",
    ),
  );
  assert.equal(
    shortlist(
      [
        job(1, {
          role: "Junior Engineer - Products, Python",
          description: "Salary Range: $55,000.00 to $60,000.00 Annually",
        }),
      ],
      prefs,
    ).length,
    0,
  );
});

test("an existing high score cannot override a recorded mandatory publishing gap", async () => {
  const { mergeOpenings } = await import("../lib/dailyDiscovery.ts");
  const listing = {
    ...job(1),
    fitScore: 85,
    fitReasons: ["Gap · Top-tier AI publications missing."],
    description:
      "Experience communicating research findings through publications in top-tier conferences.",
  };
  assert.equal(mergeOpenings([listing], [], now).length, 0);
  assert.equal(
    mergeOpenings(
      [
        {
          ...listing,
          description: "Preferred qualifications: " + listing.description,
        },
      ],
      [],
      now,
    ).length,
    1,
  );
});

test("New Grad Ashby redirects resolve only the requested listed full-time job", async (t) => {
  const { jobText } = await import("../lib/postingText.ts");
  const id = "12345678-1234-1234-1234-123456789abc";
  const description = "Recent graduate with 0 to 2 years of experience. "
    .repeat(6)
    .trim();
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url === "https://go.vansh.nyc/test")
      return Response.redirect("https://jobs.ashbyhq.com/Example/" + id);
    assert.equal(url, "https://api.ashbyhq.com/posting-api/job-board/Example");
    return Response.json({
      jobs: [
        { id: "other", descriptionPlain: "wrong" },
        {
          id,
          isListed: true,
          employmentType: "FullTime",
          descriptionPlain: description,
        },
      ],
    });
  });
  assert.equal(
    await jobText({ description: "", url: "https://go.vansh.nyc/test" }),
    description,
  );
});

test("replays are bounded, text only, and never usable as shortlist records", async () => {
  const { parseReplay, compactReviews } = await import("../lib/scanReview.ts");
  const inputs = Array.from({ length: 12 }, (_, i) =>
    job(i, { description: "Public posting ".repeat(20) }),
  );
  const rows = parseReplay(inputs);
  assert.equal(rows.length, 12);
  assert.ok(rows.every((j) => j.url === "" && j.excluded && !j.postedAt));
  assert.deepEqual(parseReplay([...inputs, inputs[0]]), []);
  assert.deepEqual(parseReplay([{ role: "Invalid" }]), []);
  const reviews = new Map(rows.map((j) => [
    j.externalId,
    { score: 100, reason: "eligibility", note: 'a"\\é'.repeat(150) },
  ]));
  const report = compactReviews(rows, reviews);
  assert.ok(JSON.stringify(report).length < 1650);
  reviews.delete("2");
  assert.equal(compactReviews(rows, reviews)[2], null);
});

test("Arlington's salary floor applies to offer text in new and previously scored jobs", () => {
  const listing = job(1, {
    role: "Junior Software Engineer - .NET/Angular",
    location: "Arlington County, Arlington, VA",
    fitScore: 88,
    excluded: false,
    description: "What we offer: $75,000 – $86,000 depending on demonstrated ability and interview performance.",
  });
  assert.equal(effectiveMinSalary(listing.location, 85000), 111000);
  assert.deepEqual(shortlist([listing], prefs), []);
  assert.deepEqual(mergeOpenings([listing], [], now), []);
  const exact = { ...listing, description: "What we offer: $75k–$111k" };
  assert.equal(mergeOpenings([exact], [], now)[0].salaryMax, 111000);
  assert.deepEqual(mergeOpenings([exact], [], now, 100000), []);
  const bonus = { ...listing, description: "What we offer: $25,000–$35,000 signing bonus." };
  assert.equal(shortlist([bonus], prefs).length, 1);
});

test("interim Secret eligibility still matters when current clearance is waived", () => {
  const listing = job(2, {
    description: "You do not need an active clearance to apply. If you do not have one, you need to be eligible for an interim Secret — and we sponsor.",
  });
  assert.equal(isDefenseJob(listing), true);
  assert.equal(shortlist([listing], prefs).length, 0);
  assert.equal(isDefenseJob({description: "No active clearance required. Secret clearance is optional."}), false);
});

test("required .NET experience needs evidence even if absent from the skills list", async () => {
  const { skillCheck } = await import("../lib/jobFit.ts");
  const required = "Hands-on experience with ASP.NET Core is required.";
  assert.equal(skillCheck(required, "TypeScript and C#", []).unsupported, true);
  assert.equal(skillCheck(required, "Built an ASP.NET Core API", []).unsupported, false);
  assert.equal(skillCheck("Prior .NET experience is not required.", "TypeScript", []).unsupported, false);
  assert.equal(skillCheck("Experience with .NET or Java required.", "Java", []).unsupported, false);
});

test("mandatory degree gates apply to stored results and respect alternative paths", async () => {
  const { qualificationGap } = await import("../lib/entryRules.mjs");
  const bank = { education: [{ degree: "B.S." }] };
  const description = "What we need to see: Pursuing or recently completed a PhD in Deep Learning or Formal theorem proving or related field (or equivalent experience) Strong theoretical foundations in deep learning. Hands-on experience with Lean-4 (Mathlib) proof assistant.";
  const record = job(90, { fitScore: 75, description });
  assert.deepEqual(mergeOpenings([record], [], now, 85000, bank), []);
  assert.equal(qualificationGap(description, { education: [{ degree: "Ph.D." }] }), "");
  for (const text of [
    "Bachelor's, master's or PhD in CS",
    "Bachelor's required. PhD preferred.",
    "Candidates who plan to attend PhD programs in the future are welcome.",
    "Nice to have: Completed a doctorate.",
  ]) assert.equal(qualificationGap(text, bank), "", text);
});

test("printed USD salary ranges are evaluated against the same local floor", async () => {
  const { eligiblePay } = await import("../lib/dailyDiscovery.ts");
  const listing = job(1, { location: "Santa Clara, CA", description: "Expected base salary range for this position is 165,000 USD – 312,000 USD." });
  assert.deepEqual(eligiblePay(listing), {salaryMin:165000,salaryMax:312000});
  assert.equal(eligiblePay({...listing,description:"Base salary USD 95,000 – USD 129,000."}),null);
});

test("validate level I independently and keep optional relocation separate from technical fit", async () => {
  const { allowsRelocation } = await import("../lib/jobFit.ts");
  assert.equal(verifiedEntry(job(1,{role:"Data Scientist 1, 2, Or 3",description:"Data Scientist I: Bachelor's degree required."}),"Level 1 data scientist"),true);
  assert.equal(verifiedEntry(job(1,{role:"AI Forward Deployed Engineer",description:"Bachelor's degree or minimum 3 years' experience."}),"Bachelor's degree"),false);
  const relocate = "Candidates must live in the Greater Cincinnati area or be willing to relocate.";
  assert.equal(allowsRelocation(relocate), true);
  const strict = "Candidates must live in the Greater Cincinnati area.";
  assert.equal(allowsRelocation(strict),false);
});

test("infer basic web skills from demonstrated work only, never unrelated frameworks", async () => {
  const { inferredFoundations } = await import("../lib/jobFit.ts");
  const infer = tools => inferredFoundations({experiences:[],projects:[{tools}],skills:[{items:["Next.js"]}]}).map(x=>x.skill);
  assert.deepEqual(infer([]), []);
  assert.deepEqual(infer(["React Native"]), []);
  assert.deepEqual(infer(["React"]), ["HTML","JavaScript"]);
  assert.deepEqual(infer(["Next.js","Tailwind CSS","FastAPI"]), ["HTML","JavaScript","CSS","Python"]);
  assert.deepEqual(infer(["TypeScript"]),["JavaScript"]);
});

test("a verified degree alternative can stand in for a junior label, never for independent requirements", async t => {
  const { bachelorRoute } = await import("../lib/jobFit.ts");
  const description = "Bachelor's degree, preferably in Computer Science or a related engineering field or minimum 3 years' experience in software development. HTML required.";
  const education = [{degree:"B.S.",field:"Computer Science",gradDate:"2099-05-01"}];
  assert.ok(bachelorRoute(description, education));
  assert.equal(bachelorRoute(description, []),false);
  assert.equal(bachelorRoute("Bachelor's degree and 3 years of experience",education),false);
  assert.equal(bachelorRoute("Bachelor's degree plus 1 year or 3 years of experience", education),false);
  const profile = {experiences:[],projects:[{id:"p",tools:["Next.js"]}],education,skills:[{items:["HTML"]}],certifications:[]};
  const jobs = [0,1,2,3].map(i=>({...job(i),role:"AI Forward Deployed Engineer",description,fitReasons:[]}));
  t.mock.method(globalThis,"fetch", async (_,options)=>{
    assert.match(options.body, /foundations/);
    const rows=jobs.map((_,index)=>({index,score:85,entryLevel:true,fullTime:true,eligible:true,
      graduation:index===2?"incompatible":"uncertain",minimumYears:index===1?3:0,
      criticalTools:index===3?["HTML","WordPress"]:["HTML"],gap:"",missingMandatory:"",
      practicalRequirementMissing:false,evidence:"Bachelor's degree",support:0}));
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(rows)}]}}]});
  });
  jobs[3].description+=" WordPress required.";
  const matches=await compareJobs(profile,jobs,"test",1000);
  assert.equal(matches.length,1);
  assert.equal(matches[0].fitScore,85);
  assert.ok(matches[0].fitReasons.includes("Inferred · HTML from Next.js"));
  assert.ok(matches[0].fitReasons.includes("Check degree and start date requirements"));
  assert.deepEqual(profile.projects[0].tools,["Next.js"]);
});

test("explicit review windows preserve posting time and expire without renewing on a scan",()=>{
  const ordinary=job(100,{postedAt:new Date(now-10*DAY).toISOString(),fitScore:85});
  const requested={...ordinary,requestedAt:new Date(now).toISOString()};
  assert.equal(mergeOpenings([ordinary],[],now).length,0);
  assert.equal(mergeOpenings([requested],[],now)[0].postedAt,ordinary.postedAt);
  assert.equal(mergeOpenings([requested],[],now+3*DAY).length,0);
  assert.equal(mergeOpenings([requested],[ordinary],now).length,0);
  assert.equal(shortlist([requested],prefs).length,0);
});

test("missing hours are allowed, explicit part-time only roles are excluded", async () => {
  const { allowedEmploymentType, explicitlyPartTime, targetTitle } = await import("../lib/entryRules.mjs");
  for (const type of [undefined, "", [], "Regular", ["PART_TIME", "FULL_TIME"]])
    assert.equal(allowedEmploymentType(type), true);
  for (const type of ["PartTime", ["PART_TIME"], "Contract", "Internship"])
    assert.equal(allowedEmploymentType(type), false);
  assert.equal(targetTitle("Software Engineer - Part-time"), false);
  assert.equal(targetTitle("Software Engineer - Full-time or part-time"), true);
  assert.equal(explicitlyPartTime("", "This position is part-time."), true);
  assert.equal(explicitlyPartTime("", "Part-time benefits vary."), false);
  assert.equal(explicitlyPartTime("", "Job type: Full-time or part-time"), false);
});

test("examples stay separate from independently required tools and experience", async () => {
  const { splitToolExamples, skillCheck } = await import("../lib/jobFit.ts");
  const text = "Hands-on experience with frameworks (e.g., .NET, Django). SQL required.";
  const result = splitToolExamples(text);
  assert.deepEqual(result.examples, [".NET, Django"]);
  assert.match(result.requirements, /SQL required/);
  assert.equal(skillCheck(text, "Django", []).unsupported, false);
  assert.equal(skillCheck(text + " Hands-on experience with .NET required.", "Django", []).unsupported, true);
  assert.deepEqual(splitToolExamples("Use a language like Ruby or Python; C++ required.").examples, ["Ruby or Python"]);
});

test("entry routes support education substitutions, coding projects and structured experience fields", async t => {
  const { bachelorRoute } = await import("../lib/jobFit.ts");
  const education = [{ degree: "BS", field: "Computer Science" }];
  const substitution = "Additional Required Qualifications • Bachelor’s degree or foreign equivalent required from an accredited institution. Will also consider three years of progressive experience in the specialty in lieu of every year of education.";
  const coding = "Required/minimum qualifications Bachelor's Degree in Computer Science with proven experience coding in languages including Java or Python OR equivalent experience. Additional or preferred qualifications Bachelor's Degree AND 2+ years technical engineering experience.";
  const fields = "Range of Year Experience-Max Year 5 Range of Year Experience-Min Year 0";
  const conditional = "Ability to obtain and maintain a U.S. citizen security clearance, if required for client or federal program support.";
  const jobs = [substitution, coding, fields + " " + conditional].map((description, i) => ({
    ...job(i), role:["Generative AI Engineer","Software Engineer","Associate Application Developer"][i],description,fitReasons:[]
  }));
  assert.equal(shortlist(jobs,prefs).length,3);
  assert.ok(bachelorRoute(substitution, education));
  assert.ok(bachelorRoute(coding, education));
  assert.equal(bachelorRoute(coding, []), false);
  for (const text of [coding, substitution]) {
    const minimum = text + " Required qualifications: Must have three years of industry experience.";
    assert.equal(bachelorRoute(minimum, education), false);
    assert.equal(shortlist([job(4,{description:minimum})],prefs).length,0);
  }
  assert.equal(verifiedEntry(job(8,{description:fields.replace("Year 0","Year 10")}),"unknown"),false);
  for (const description of [conditional+" Active TS/SCI clearance required.", "Must hold an active security clearance.", "Must be able to obtain a Secret clearance if required."]) {
    assert.ok(isDefenseJob({description}));
  }
  assert.ok(isDefenseJob({company:"Lockheed Martin",description:conditional}));
  const profile = { education, experiences:[], projects:[{id:"code",tools:["Python"]}],skills:[],certifications:[] };
  t.mock.method(globalThis,"fetch",async()=>{
    const rows=jobs.map((_,index)=>({index,score:90,entryLevel:true,eligible:true,
      graduation:"compatible",minimumYears:0,criticalTools:[],gap:"",missingMandatory:"",
      practicalRequirementMissing:false,evidence:"Bachelor's degree",support:0}));
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(rows)}]}}]});
  });
  const matches=await compareJobs(profile,jobs,"test",1000);
  assert.equal(matches.length,3);
  assert.ok(matches[2].fitReasons.some(reason=>reason.includes("clearance")));
});

test("structured experience fields do not override a firm minimum or fixed pay", () => {
  const description = "Range of Year Experience-Max Year 5 Range of Year Experience-Min Year 0";
  assert.equal(shortlist([job(6,{description:description.replace("Year 0","Year 3")})],prefs).length,0);
  assert.equal(shortlist([job(7,{description:description+" Pay Rate (Salary Range) 75000"})],prefs).length,0);
  assert.equal(shortlist([job(8,{description:description+" Pay Rate (Salary Range) 75000 to 165000"})],prefs).length,1);
});

test("explicit entry titles verify independently of the model quote", () => {
  for (const role of ["AI Software Engineer New Grad", "Software Engineer — New‑Grad 2027",
    "New College Graduate, Software Engineer", "Data Scientist (Entry Level)", "Junior Developer - Software"]) {
    assert.ok(verifiedEntry({role,description:"Build APIs."}, ""), role);
  }
  for (const role of ["Software Engineer", "Senior Software Engineer - New Grad",
    "Software Engineer - No New Grads", "Software Engineer - Graduate School"]) {
    assert.equal(verifiedEntry({role,description:"Build APIs."}, "New Grad"), false, role);
  }
});

test("Loop-style posting retains late qualifications, title and examples without weakening hard gates", async t => {
  const { jobText } = await import("../lib/postingText.ts");
  const role = "AI Software Engineer New Grad";
  const description = "Build AI products. ".repeat(325) +
    "Graduating with a BS or higher in a STEM field; available to start full-time in 2027. Languages such as Python or Java.";
  assert.equal(await jobText({description,url:""},12000),description);
  const profile = {experiences:[],projects:[{id:"project",tools:["Python"]}],
    education:[{degree:"BS",field:"Computer Science",gradDate:"May 9, 2027"}],skills:[],certifications:[]};
  const variants = [{},{entryLevel:false},{minimumYears:3},{missingMandatory:"Required certification"},
    {graduation:"incompatible"},{eligible:false},{score:69},{practicalRequirementMissing:true}];
  const jobs = variants.map((_,i)=>({...job(i),role,description,fitReasons:[]}));
  t.mock.method(globalThis,"fetch",async (_,options)=>{
    const text=JSON.parse(options.body).contents[0].parts[0].text;
    const payload=JSON.parse(text.slice(text.lastIndexOf("\n")+1));
    assert.equal(payload.jobs[0].role,role);
    assert.equal(payload.jobs[0].description,description);
    assert.equal(payload.jobs[0].entryTitle,"New Grad");
    assert.deepEqual(payload.jobs[0].examples,["Python or Java"]);
    const rows=variants.map((patch,index)=>({index,entryLevel:true,minimumYears:0,eligible:true,
      score:92,graduation:"compatible",support:0,missingMandatory:"",criticalTools:[],gap:"",
      practicalRequirementMissing:false,evidence:"Graduating with a BS or higher in a STEM field",...patch}));
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(rows)}]}}]});
  });
  const matches=await compareJobs(profile,jobs,"test",1000);
  assert.deepEqual(matches.map(j=>j.externalId),["0","1"]);
  assert.equal(shortlist([job(1,{role,description:"Minimum 4 years of professional experience required."})],prefs).length,0);
});

test("ambiguous analyst roles need both technical work and tools after retrieval", () => {
  const description = "Use SQL on Snowflake to build dashboards and data models.";
  for (const role of ["Business Analyst", "Insights Analyst", "Product Analyst"]) {
    assert.equal(shortlist([job(1, { role })], prefs).length, 1);
    assert.equal(shortlist([job(1, { role, description })], prefs).length, 1);
    assert.equal(shortlist([job(1, { role, description })], {...prefs,focus:"software"}).length, 0);
    for (const text of ["Write reports", "Attend SQL workshops", "Review dashboards"]) {
      const reasons = [];
      shortlist([job(1, {role,description:text})],prefs,(_,reason)=>reasons.push(reason));
      assert.deepEqual(reasons, ["title_or_scope"]);
    }
  }
  assert.equal(shortlist([job(2, {role:"Senior Business Analyst",description})], prefs).length, 0);
  assert.equal(shortlist([job(3, {role:"Business Analyst",description,company:"MITRE"})], prefs).length, 0);
});
test("employer descriptions verify entry routes even with a paraphrased quote", async () => {
  const { verifiedEntry } = await import("../lib/jobFit.ts");
  assert.ok(verifiedEntry(job(1,{role:"Software Developer 1",description:"Seeking new graduates for Summer 2027."}),""));
  assert.ok(verifiedEntry(job(2,{role:"Business Analyst",description:"Demonstrated early-career experience through internships, SQL and dashboards."}),""));
  assert.equal(verifiedEntry(job(3,{role:"Senior Software Developer",description:"Seeking new graduates."}),""),false);
});
test("short links to Hirebridge and PrismHR read only the requested posting", async t => {
  const {jobText} = await import("../lib/postingText.ts");
  const title = "Junior Developer";
  const description = "Build APIs using Python and SQL. ".repeat(10);
  const hire = "https://recruit.hirebridge.com/v3/jobs/jobdetails.aspx?cid=12&jid=34";
  const prism = "https://example.prismhr-hire.com/job/123";
  t.mock.method(globalThis,"fetch",async (url, opts) => {
    if(url==="https://go.vansh.nyc/test") return Response.redirect(hire);
    assert.equal(opts.redirect,"error");
    if(url===hire) return new Response('<span id="post_jobtitle">'+title+'</span><section id="post_html_jobdesc">'+description+'</section><section id="post_html_skilldesc">Qualifications: Git</section>Footer');
    assert.equal(url,prism);
    return new Response('<script type="application/ld+json">'+JSON.stringify({"@type":"JobPosting",title,description,datePosted:"2026-12-29T13:34:42-06:00",url:prism+"/developer"})+'</script>');
  });
  const read = (url,role=title) => jobText({url,role,description:""});
  assert.equal(await read("https://go.vansh.nyc/test"),description+"Qualifications: Git");
  assert.equal(await read(prism+"/developer"),description.trim());
  const dates = [];
  await jobText({url:prism,description:"",role:title},12000,date=>dates.push(date));
  assert.deepEqual(dates,["2026-12-29T13:34:42-06:00"]);
  for(const url of [hire,prism]) assert.equal(await read(url,"Other role"),"");
  assert.equal(await read(prism.replace(".com/",".com.example.net/")),"");
});

test("responsibility stacks do not become prerequisite skills", async () => {
  const { toolRequirements, inferredFoundations, verifiedEntry } = await import("../lib/jobFit.ts");
  const skills = toolRequirements("Build APIs using Azure SQL. Requirements: Python and SQL. Nice to have: Docker.");
  assert.match(skills,/Python and SQL/);
  assert.doesNotMatch(skills,/Azure|Docker/);
  assert.match(toolRequirements("Must know Azure SQL. Requirements: Python."),/Azure SQL/);
  const alternative = "Hands-on experience with Claude Code or another AI coding tool.";
  assert.doesNotMatch(toolRequirements(alternative),/Claude Code/);
  assert.match(toolRequirements(alternative + " Claude Code is mandatory."),/Claude Code/);
  assert.ok(inferredFoundations({projects:[],experiences:[{tools:["GitLab CI/CD"]}]}).some(f=>f.skill==="Git"));
  assert.equal(verifiedEntry(job(1,{role:"Software Developer",description:"Not seeking new graduates."}),""),false);
});
