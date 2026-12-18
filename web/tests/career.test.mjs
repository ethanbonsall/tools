import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import {
  buildTailoredResume,
  computeActivityTrend,
  computeFunnel,
  careerPaths,
  emptyProfile,
  mergeParsedIntoProfile,
  parseResumeText,
  readCareerAppEntry,
  readCareerProfileEntry,
  scoreJobFit,
  transitionStatus,
  writeCareerAppEntry,
  writeCareerProfileEntry,
} from "../lib/career.ts";
import { renderResumeHtml } from "../lib/careerPdf.ts";
import { extractPdfText } from "../lib/pdfText.ts";

const sampleProfile = (() => {
  const p = emptyProfile("user-1");
  p.full_name = "Alex Rivera";
  p.email = "alex@example.test";
  p.headline = "Senior Full-Stack Engineer";
  p.summary = "Built TypeScript and React systems at scale.";
  p.experiences = [
    {
      id: "exp-1",
      company: "CloudCo",
      role: "Senior Software Engineer",
      location: "Remote",
      startDate: "2023-01",
      endDate: "",
      current: true,
      bullets: [
        "Reduced API p99 latency by 42% using PostgreSQL query tuning and Redis caching.",
        "Mentored 4 junior engineers on React and TypeScript best practices.",
      ],
      tools: ["TypeScript", "React", "PostgreSQL", "Next.js"],
      metrics: "42% latency reduction",
    },
    {
      id: "exp-2",
      company: "RetailOld",
      role: "Store Associate",
      location: "Austin, TX",
      startDate: "2018-05",
      endDate: "2019-08",
      current: false,
      bullets: ["Managed inventory and point-of-sale checkout."],
      tools: [],
      metrics: "",
    },
  ];
  p.skills = [
    {
      id: "sk-1",
      category: "Languages",
      items: ["TypeScript", "SQL", "Python"],
    },
  ];
  p.targeting = {
    ...p.targeting,
    targetTitles: ["Senior Software Engineer"],
    salaryMin: 150000,
    salaryMax: 200000,
    remotePref: "remote",
    excludedCompanies: ["BadCorp"],
    excludedKeywords: ["clearance"],
  };
  return p;
})();

test("scoreJobFit rewards aligned roles and excludes blocked companies or keywords", () => {
  const good = scoreJobFit(
    {
      company: "GoodTech",
      role: "Senior Software Engineer",
      location: "Remote (US)",
      salaryMin: 165000,
      salaryMax: 195000,
      description: "We need TypeScript, React, Next.js, and PostgreSQL.",
    },
    sampleProfile,
  );
  assert.equal(good.excluded, false);
  assert.ok(good.score >= 75, `expected high score, got ${good.score}`);

  const blocked = scoreJobFit(
    {
      company: "BadCorp Inc.",
      role: "Senior Software Engineer",
      description: "TypeScript React",
    },
    sampleProfile,
  );
  assert.equal(blocked.excluded, true);
  assert.equal(blocked.score, 0);

  const kwBlocked = scoreJobFit(
    {
      company: "DefenseCo",
      role: "Senior Software Engineer",
      description: "Requires active security clearance.",
    },
    sampleProfile,
  );
  assert.equal(kwBlocked.excluded, true);
});

test("buildTailoredResume selects relevant grounded facts and escapes HTML in PDF output", () => {
  const snapshot = buildTailoredResume(
    {
      company: "DataCorp",
      role: "Full-Stack Engineer",
      description: "Looking for PostgreSQL performance tuning and TypeScript React.",
    },
    sampleProfile,
    { maxRoles: 1 },
  );
  assert.equal(snapshot.experiences.length, 1);
  assert.equal(snapshot.experiences[0].company, "CloudCo");
  assert.match(snapshot.experiences[0].bullets[0], /PostgreSQL/);
  assert.deepEqual(snapshot.omittedExperiences, ["Store Associate at RetailOld"]);

  const malicious = { ...sampleProfile, full_name: '<script>alert(1)</script>' };
  const html = renderResumeHtml(snapshot, malicious);
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
});

test("funnel and weekly activity trend agree with application stage history", () => {
  const baseApp = (id) => ({
    id,
    user_id: "user-1",
    company: `Co ${id}`,
    role: "Engineer",
    status: "Saved",
    source: "Manual",
    job_url: "",
    location: "",
    remote_type: "",
    salary_min: null,
    salary_max: null,
    salary_currency: "USD",
    job_description: "",
    fit_score: null,
    fit_reasons: [],
    last_activity_at: "2026-12-10T12:00:00Z",
    stage_history: [{ stage: "Saved", at: "2026-12-10T12:00:00Z" }],
    resume_snapshot: null,
    cover_letter: "",
    qa_answers: [],
    notes: "",
  });

  const a1 = transitionStatus(baseApp(1), "Applied", "2026-12-10T12:00:00Z");
  let a2 = transitionStatus(baseApp(2), "Applied", "2026-12-11T12:00:00Z");
  a2 = transitionStatus(a2, "Interview", "2026-12-14T12:00:00Z");
  let a3 = transitionStatus(baseApp(3), "Applied", "2026-12-12T12:00:00Z");
  a3 = transitionStatus(a3, "Assessment", "2026-12-13T12:00:00Z");
  a3 = transitionStatus(a3, "Rejected", "2026-12-15T12:00:00Z");
  const a4 = baseApp(4); // Saved only

  const funnel = computeFunnel([a1, a2, a3, a4]);
  assert.equal(funnel.totalTracked, 4);
  assert.equal(funnel.totalSubmitted, 3);
  assert.equal(funnel.noResponse, 1);
  assert.equal(funnel.assessment, 1);
  assert.equal(funnel.interview, 1);
  assert.equal(funnel.rejected, 1);
  assert.equal(funnel.responseRate, 67);
  const outcomes = computeFunnel([
    transitionStatus(a1, "No response"),
    transitionStatus(a2, "Position closed"),
  ]);
  assert.equal(outcomes.closed, 1);
  assert.equal(outcomes.noResponse, 1);
  assert.equal(outcomes.interview, 1);
  assert.equal(outcomes.rejected + outcomes.withdrawn, 0);
  assert.equal(outcomes.responseRate, 50);

  const trend = computeActivityTrend([a1, a2, a3, a4], 4, new Date("2026-12-17T12:00:00Z"));
  const totalSub = trend.reduce((s, w) => s + w.submitted, 0);
  const totalRes = trend.reduce((s, w) => s + w.responses, 0);
  assert.equal(totalSub, 3);
  assert.equal(totalRes, 2);
});

test("workspace_entries fallback round-trips career profile and applications", () => {
  const encodedProfile = writeCareerProfileEntry(sampleProfile);
  const decodedProfile = readCareerProfileEntry(encodedProfile, "user-1");
  assert.equal(decodedProfile.full_name, "Alex Rivera");
  assert.equal(decodedProfile.experiences[0].company, "CloudCo");

  const encodedApp = writeCareerAppEntry({
    company: "Acme",
    role: "Staff Engineer",
    status: "Assessment",
    source: "Manual",
    job_url: "https://example.test",
    location: "Remote",
    remote_type: "Remote",
    salary_min: 180000,
    salary_max: 210000,
    salary_currency: "USD",
    job_description: "",
    fit_score: 88,
    fit_reasons: ["Remote match"],
    applied_at: "2026-12-17T12:00:00Z",
    last_activity_at: "2026-12-17T12:00:00Z",
    stage_history: [{ stage: "Assessment", at: "2026-12-17T12:00:00Z" }],
    resume_snapshot: null,
    cover_letter: "",
    qa_answers: [],
    notes: "",
  });
  assert.equal(encodedApp.stage, "Applied");
  const decodedApp = readCareerAppEntry(
    { id: 42, ...encodedApp, created_at: "2026-12-17T12:00:00Z" },
    "user-1",
  );
  assert.equal(decodedApp?.status, "Assessment");
  assert.equal(decodedApp?.fit_score, 88);
});

test("parseResumeText populates contact, experience, projects, education, skills, and merges cleanly", () => {
  const resumeText = `
Jordan Lee
jordan.lee@example.test | (555) 234-5678 | Austin, TX | github.com/jlee | linkedin.com/in/jlee
Senior Backend Engineer

Summary
Backend engineer specializing in distributed PostgreSQL and TypeScript services.

Experience
Senior Software Engineer | Acme Cloud | Jan 2022 - Present | Remote
• Scaled ingestion pipeline to 50k events/sec with 99.98% uptime.
• Cut database query costs by 35% through index optimization.

Software Engineer - Beta Labs - 2019 - 2021
- Built React and Node.js dashboards for customer analytics.

Projects
Homebase | TypeScript, Next.js, Supabase
• Built personal workspace suite with strict Postgres RLS.

Education
University of Texas at Austin | May 2019
B.S. in Computer Science, GPA: 3.85

Skills
Languages: TypeScript, Python, SQL
Frameworks: React, Next.js, Node.js

Certifications
AWS Certified Developer — Amazon (2023)
`;

  const parsed = parseResumeText(resumeText);
  assert.equal(parsed.full_name, "Jordan Lee");
  assert.equal(parsed.email, "jordan.lee@example.test");
  assert.equal(parsed.phone, "(555) 234-5678");
  assert.equal(parsed.location, "Austin, TX");
  assert.equal(parsed.headline, "Senior Backend Engineer");
  assert.equal(parsed.links.length, 2);
  assert.equal(parsed.experiences.length, 2);
  assert.equal(parsed.experiences[0].company, "Acme Cloud");
  assert.equal(parsed.experiences[0].current, true);
  assert.equal(parsed.experiences[0].bullets.length, 2);
  assert.equal(parsed.projects.length, 1);
  assert.deepEqual(parsed.projects[0].tools, ["TypeScript", "Next.js", "Supabase"]);
  assert.equal(parsed.education.length, 1);
  assert.equal(parsed.education[0].degree, "B.S.");
  assert.equal(parsed.education[0].field, "Computer Science");
  assert.equal(parsed.education[0].gpa, "3.85");
  assert.equal(parsed.skills.length, 2);
  assert.equal(parsed.certifications.length, 1);

  const merged = mergeParsedIntoProfile(emptyProfile("u1"), parsed, "replace");
  assert.equal(merged.full_name, "Jordan Lee");
  assert.equal(merged.experiences.length, 2);
});

test("extractPdfText decodes compressed ToUnicode CMap hex CIDs, ObjStm fonts, and octal strings", () => {
  const cmap = [
    "beginbfchar",
    "<0001> <004A>",
    "<0002> <006F>",
    "<0003> <0072>",
    "<0004> <0064>",
    "<0005> <0061>",
    "<0006> <006E>",
    "endbfchar",
    "beginbfrange",
    "<0010> <0012> <004C>",
    "endbfrange",
  ].join("\n");
  const cmapDeflated = deflateSync(Buffer.from(cmap, "latin1"));

  const obj5 = "<< /Type /Font /Subtype /Type0 /ToUnicode 4 0 R >>";
  const obj6 = "<< /Font << /F1 5 0 R >> >>";
  const stmHdr = `5 0 6 ${obj5.length} `;
  const stmDeflated = deflateSync(
    Buffer.from(stmHdr + obj5 + obj6, "latin1"),
  );

  const content = [
    "BT",
    "/F1 12 Tf",
    "1 0 0 1 72 720 Tm",
    "[<000100020003000400050006> -220 <0010> (ee)] TJ",
    "0 -14 Td",
    "(Senior \\050Backend\\051 Engineer) Tj",
    "ET",
  ].join("\n");
  const contentDeflated = deflateSync(Buffer.from(content, "latin1"));

  const pdfBuffer = Buffer.concat([
    Buffer.from(
      "%PDF-1.5\n1 0 obj\n<< /Type /Page /Resources 6 0 R /Contents 2 0 R >>\nendobj\n",
      "latin1",
    ),
    Buffer.from(
      `2 0 obj\n<< /Length ${contentDeflated.length} /Filter /FlateDecode >>\nstream\n`,
      "latin1",
    ),
    contentDeflated,
    Buffer.from("\nendstream\nendobj\n", "latin1"),
    Buffer.from(
      `4 0 obj\n<< /Length ${cmapDeflated.length} /Filter /FlateDecode >>\nstream\n`,
      "latin1",
    ),
    cmapDeflated,
    Buffer.from("\nendstream\nendobj\n", "latin1"),
    Buffer.from(
      `7 0 obj\n<< /Type /ObjStm /N 2 /First ${stmHdr.length} /Length ${stmDeflated.length} /Filter /FlateDecode >>\nstream\n`,
      "latin1",
    ),
    stmDeflated,
    Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
  ]);

  const text = extractPdfText(pdfBuffer);
  assert.match(text, /Jordan Lee/);
  assert.match(text, /Senior \(Backend\) Engineer/);
});

test("physical PDF rows preserve wrapped bullets, URLs, project stacks and campus leadership", async () => {
  const { resumeLines } = await import("../lib/resumeLines.ts");
  const run = (x, y, str) => ({
    str,
    width: 4 * str.length,
    transform: [1, 0, 0, 1, x, y],
  });
  const text = resumeLines(
    [
      run(30, 700, "Alex Doe"),
      run(30, 680, "WORK EXPERIENCE"),
      run(30, 669, "Research Intern"),
      run(425, 669, "May 2025 - Present"),
      run(30, 658, "Example Lab"),
      run(420, 658, "Seattle, WA"),
      run(30, 647, "▪"),
      run(50, 647, "Built"),
      run(72, 647, "Python pipelines"),
      run(50, 636, "for data analysis."),
      run(30, 605, "PROJECTS"),
      run(30, 594, "Example: example.com"),
      run(416, 594, "August 2025"),
      run(30, 583, "▪ Built with FastAPI."),
      run(30, 561, "UNIVERSITY LEADERSHIP"),
      run(30, 550, "President"),
      run(30, 539, "Coding Club"),
      run(30, 528, "▪ Led workshops."),
      run(30, 506, "SKILLS & INTERESTS"),
      run(30, 495, "▪ Languages: Python, C++"),
    ].reverse(),
  );
  const p = parseResumeText(text);
  assert.equal(p.experiences.length, 2);
  assert.equal(p.experiences[0].company, "Example Lab");
  assert.deepEqual(p.experiences[0].bullets, [
    "Built Python pipelines for data analysis.",
  ]);
  assert.equal(p.experiences[1].kind, "leadership");
  assert.equal(p.projects.length, 1);
  const first = mergeParsedIntoProfile(emptyProfile("example"), p, "merge");
  const second = mergeParsedIntoProfile(first, parseResumeText(text), "merge");
  assert.equal(second.experiences.length, 2);
  assert.equal(second.projects.length, 1);
  const snap = buildTailoredResume(
    { company: "Example", role: "Developer", description: "FastAPI, Python" },
    first,
  );
  const html = renderResumeHtml(snap, {
    ...first,
    location: "<script>alert(1)</script>",
  });
  assert.match(html, /<h2>Leadership<\/h2>/);
  assert.ok(!html.includes("<script>"));
  assert.match(html, /FastAPI/);
  assert.deepEqual(p.projects[0].tools, ["FastAPI"]);
  assert.deepEqual(p.skills[0].items, ["Python", "C++"]);
});

test("Sankey counts each outcome once and keeps return offers separate", () => {
  const app = (status, stages=[], source="Gmail") => ({
    status, source, stage_history: stages.map(stage => ({ stage })),
  });
  const apps = [
    ...Array.from({length:49},()=>app("No response")),
    ...Array.from({length:29},()=>app("Rejected")),
    ...Array.from({length:3},()=>app("Position closed")),
    app("Position closed",["Assessment"]),
    app("Rejected",["Interview"]),
    app("Rejected",["Interview","Assessment","Assessment"]),
    app("Rejected",["Assessment"]),
    app("Accepted",["Offer"],"Return offer"),
  ];
  const paths = careerPaths(apps);
  assert.equal(paths.reduce((n,p)=>n+p.count,0),86);
  assert.deepEqual(paths.filter(p=>p.source==="Return offer"),[
    { source:"Return offer",steps:[],outcome:"Accepted",count:1 }
  ]);
  assert.equal(paths.filter(p=>p.source==="Submitted").reduce((n,p)=>n+p.count,0),85);
  assert.equal(paths.find(p=>p.outcome==="No response").count,49);
  const screened = paths.filter(p=>p.steps.includes("Assessment"));
  assert.equal(screened.reduce((n,p)=>n+p.count,0),4);
  assert.equal(screened.find(p=>p.steps.includes("Interview")).count,2);
  assert.equal(screened.filter(p=>p.outcome==="Rejected").reduce((n,p)=>n+p.count,0),3);
  assert.equal(screened.find(p=>p.outcome==="Position closed").count,1);
  const f=computeFunnel(apps);
  assert.equal(f.totalTracked,86);
  assert.equal(f.totalSubmitted,85);
  assert.equal(f.offer,1);
  assert.equal(f.offerRate,0);
});
