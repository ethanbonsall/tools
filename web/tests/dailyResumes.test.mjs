import test from "node:test";
import assert from "node:assert/strict";
import { normalizeProfile, buildTailoredResume } from "../lib/career.ts";
import { onePage } from "../lib/onePage.ts";
import { postingText, jobText } from "../lib/postingText.ts";
import { createCanvas } from "@napi-rs/canvas";
import { writeFile } from "node:fs/promises";

test("daily PDF fits Letter, retains extractable facts in reading order, fails closed on overflow", async () => {
  const profile = normalizeProfile({
    full_name: "Alex Jordan",
    email: "alex@example.org",
    location: "Chicago, IL",
    phone: "312-555-0164",
    education: [
      {
        school: "Example University",
        degree: "B.S. Computer Science",
        field: "",
        gradDate: "May 2026",
        gpa: "3.8",
        highlights: [],
      },
    ],
    skills: [{ category: "Languages", items: ["Python", "SQL", "TypeScript"] }],
    experiences: Array.from({ length: 4 }, (_, i) => ({
      id: String(i),
      role: "Software Engineer",
      company: "Example Labs " + i,
      location: "Chicago",
      startDate: "2024",
      endDate: "2025",
      tools: ["Python", "SQL"],
      bullets: [
        "Built a Python pipeline to process daily transaction files and flag duplicate entries for review.",
        ...Array(5).fill(
          "Documented and tested service improvements with the engineering team across three different product lines to reduce support requests and improve reliability. Measured service performance across multiple systems with distributed tracing and profiling. ".repeat(2),
        ),
      ],
    })),
    projects: [
      {
        id: "p",
        name: "Data Explorer",
        url: "https://example.com/data",
        role: "",
        tools: ["TypeScript"],
        bullets: ["Created a searchable dashboard for open data."],
      },
    ],
  });
  const source = buildTailoredResume(
    { role: "Engineer", company: "Demo", description: "Python" },
    profile,
  );
  const { pdf, draft } = await onePage(profile, source);
  assert.ok(draft.experiences.flatMap((e) => e.bullets).length < 24);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(pdf),
    standardFontDataUrl:
      process.cwd() + "/node_modules/pdfjs-dist/standard_fonts/",
  });
  try {
    const doc = await task.promise;
    assert.equal(doc.numPages, 1);
    const page = await doc.getPage(1);
    const items = (await page.getTextContent()).items.filter((i) =>
      i.str?.trim(),
    );
    assert.ok(
      items.every(
        (i) =>
          i.transform[4] >= 34 &&
          i.transform[4] + i.width <= 578 &&
          i.transform[5] >= 34 &&
          i.transform[5] <= 758,
      ),
    );
    assert.ok(
      (await page.getAnnotations()).some(
        (a) => a.url === "https://example.com/data",
      ),
    );
    const text = items.map((i) => i.str).join(" ");
    assert.match(
      text,
      /Alex Jordan.*alex@example.org.*EDUCATION.*WORK EXPERIENCE.*Built a Python pipeline.*PROJECTS.*Data Explorer.*SKILLS & INTERESTS/,
    );
    if (process.env.RENDER_SAMPLE) {
      const canvas = createCanvas(612, 792);
      await page.render({
        canvasContext: canvas.getContext("2d"),
        viewport: page.getViewport({ scale: 1 }),
      }).promise;
      await writeFile(process.env.RENDER_SAMPLE, canvas.toBuffer("image/png"));
    }
  } finally {
    await task.destroy();
  }
  await assert.rejects(
    onePage({ ...profile, full_name: "A".repeat(300) }, source),
  );
  await assert.rejects(onePage({ ...profile, email: "" }, source));
});
test("public job extraction excludes contacts and refuses non-board hosts", async () => {
  assert.equal(
    postingText("<p>Python</p> name@site.org 123-456-7890"),
    "Python",
  );
  for (const url of [
    "https://jobs.lever.co.example.org/abc/def",
    "https://localhost/",
    "http://jobs.lever.co/abc/def",
  ])
    assert.equal(await jobText({ url, description: "" }), "");
});
