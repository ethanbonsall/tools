import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { CareerProfile, ResumeSnapshot } from "./career";

const join = (...values: string[]) => values.filter(Boolean).join(" | ");
const clean = (value: string) =>
  value
    .normalize("NFC")
    .replace(/[\u2010\u2011\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

export async function onePage(profile: CareerProfile, source: ResumeSnapshot) {
  const draft = structuredClone(source);
  if (
    !profile.full_name.trim() ||
    !profile.email.trim() ||
    !(draft.experiences.length || draft.projects.length)
  )
    throw Error("Incomplete profile");
  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([612, 792]);
  doc.setTitle(profile.full_name + " - " + draft.targetRole);
  function measure(size: number) {
    let y = 756;
    const lines: {
      text: string;
      x: number;
      y: number;
      weight: boolean;
      size: number;
      rule: boolean;
    }[] = [];
    function block(
      value: string,
      weight = false,
      gap = 0,
      pt = size,
      bullet = false,
      rule = false,
    ) {
      const text = clean(value);
      if (!text) return;
      const font = weight ? bold : normal;
      y -= gap;
      let row = bullet ? "-" : "";
      const flush = () => {
        y -= pt;
        lines.push({
          text: row,
          x: 40 + (bullet && !row.startsWith("- ") ? 10 : 0),
          y,
          weight,
          size: pt,
          rule,
        });
        y -= pt * 0.23;
        row = "";
      };
      for (const word of text.split(" ")) {
        const proposed = row ? row + " " + word : word;
        if (font.widthOfTextAtSize(proposed, pt) > 532 - (bullet ? 10 : 0)) {
          if (row) flush();
          if (font.widthOfTextAtSize(word, pt) > 522) return void (y = -1000);
        }
        row = row ? row + " " + word : word;
      }
      if (row) flush();
    }
    const section = (name: string) =>
      block(name, true, 8, size + 1, false, true);
    block(profile.full_name, true, 0, 21);
    block(join(profile.email, profile.phone, profile.location), false, 1);
    block(
      profile.links.map((l) => l.url.replace(/^https?:\/\//, "")).join(" | "),
    );
    if (draft.summary) {
      section("Summary");
      block(draft.summary, false, 4);
    }
    if (draft.education.length) section("Education");
    for (const e of draft.education) {
      block(join(e.school, e.gradDate), true, 4);
      block(
        join(
          e.degree,
          e.field,
          e.gpa ? (/^gpa/i.test(e.gpa) ? e.gpa : "GPA " + e.gpa) : "",
        ),
      );
      for (const h of e.highlights) block(h);
    }
    if (draft.skills.length) section("Technical Skills");
    for (const [i, g] of draft.skills.entries())
      block(
        (g.category ? g.category + ": " : "") + g.items.join(", "),
        false,
        i ? 1 : 4,
      );
    for (const kind of ["work", "projects", "leadership"]) {
      const rows =
        kind === "projects"
          ? draft.projects
          : draft.experiences.filter((e) => (e.kind ?? "work") === kind);
      if (rows.length)
        section(
          kind === "work"
            ? "Experience"
            : kind === "projects"
              ? "Projects"
              : "Leadership",
        );
      for (const e of rows) {
        block(
          "company" in e
            ? join(e.role, e.company, e.location, e.dates)
            : join(e.name, e.role, e.dates),
          true,
          5,
        );
        if (e.tools?.length) block("Tools: " + e.tools.join(", "));
        for (const b of e.bullets) block(b, false, 1, size, true);
      }
    }
    if (draft.certifications.length) section("Certifications");
    for (const c of draft.certifications)
      block(join(c.name, c.issuer, c.date), false, 3);
    return y >= 34 ? lines : null;
  }
  for (let pass = 0; pass < 60; pass++) {
    for (const size of [11, 10.5, 10]) {
      const fit = measure(size);
      if (!fit) continue;
      const text = fit
        .map((l) => l.text)
        .join(" ")
        .toLowerCase();
      draft.matchedKeywords = draft.matchedKeywords.filter((k) =>
        text.includes(k.toLowerCase()),
      );
      for (const l of fit) {
        page.drawText(l.text, {
          x: l.x,
          y: l.y,
          font: l.weight ? bold : normal,
          size: l.size,
          color: rgb(0.08, 0.12, 0.17),
        });
        if (l.rule)
          page.drawLine({
            start: { x: 40, y: l.y - 3 },
            end: { x: 572, y: l.y - 3 },
            thickness: 0.55,
            color: rgb(0.45, 0.5, 0.55),
          });
      }
      const pdf = await doc.save({ useObjectStreams: false });
      if ((await PDFDocument.load(pdf)).getPageCount() !== 1)
        throw Error("Invalid pagination");
      return { draft, pdf };
    }
    const removable = [...draft.experiences, ...draft.projects]
      .reverse()
      .sort((a, b) => b.bullets.length - a.bullets.length)[0];
    if (draft.summary) draft.summary = "";
    else if (removable?.bullets.length > 1) removable.bullets.pop();
    else if (draft.certifications.length) draft.certifications.pop();
    else if (draft.projects.length > 1) draft.projects.pop();
    else if (draft.experiences.length > 1) {
      const e = draft.experiences.pop()!;
      draft.omittedExperiences.push(e.role + " at " + e.company);
    } else if (draft.projects.length && draft.experiences.length)
      draft.projects.pop();
    else break;
  }
  throw Error("Cannot fit résumé safely");
}
