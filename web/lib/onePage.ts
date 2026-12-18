import { PDFDocument, PDFName, PDFString, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { CareerProfile, ResumeSnapshot } from "./career";

const embedded = [process.env.RESUME_REGULAR, process.env.RESUME_BOLD];
const fonts = [400, 700].map((weight) =>
  path.join(
    process.cwd(),
    "node_modules/@fontsource/eb-garamond/files",
    "eb-garamond-latin-" + weight + "-normal.woff",
  ),
);
const clean = (s: string) =>
  s
    .normalize("NFC")
    .replace(/[\u2010\u2011\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
function link(url: string) {
  if (!url || /^[a-z]+:(?!\/\/)/i.test(url)) return;
  try {
    const u = new URL(url.includes("://") ? url : "https://" + url);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return;
    return {
      text: u.href.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""),
      url: u.href,
    };
  } catch {
    return;
  }
}
type Span = { text: string; bold?: boolean; url?: string };
type Run = Span & { x: number; y: number; size: number; width: number };
export async function onePage(profile: CareerProfile, source: ResumeSnapshot) {
  const draft = structuredClone(source);
  draft.layoutVersion = 2;
  if (
    !profile.full_name.trim() ||
    !profile.email.trim() ||
    !(draft.experiences.length || draft.projects.length)
  )
    throw Error("Incomplete profile");
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [normal, bold] = await Promise.all(
    fonts.map(async (file, i) =>
      doc.embedFont(
        embedded[i] ? Buffer.from(embedded[i], "base64") : await readFile(file),
        {
          subset: true,
          features: { liga: false, clig: false, kern: false },
        },
      ),
    ),
  );
  const supported = new Set(normal.getCharacterSet());
  const page = doc.addPage([612, 792]);
  doc.setTitle(profile.full_name + " - " + draft.targetRole);
  const widths = new Map<string, number>();
  function width(s: Span, size: number) {
    const key = Number(!!s.bold) + s.text;
    if (!widths.has(key))
      widths.set(key, (s.bold ? bold : normal).widthOfTextAtSize(s.text, 1));
    return widths.get(key)! * size;
  }
  function measure(size: number, gap: number) {
    let y = 748;
    const runs: Run[] = [],
      rules: number[] = [],
      bullets: number[] = [];
    function line(
      parts: Span[],
      pt: number,
      left = 36,
      right = 576,
      center = false,
    ) {
      const length = parts.reduce((n, p) => n + width(p, pt), 0);
      if (length > right - left + 0.01) y = -1000;
      let x = center ? (left + right - length) / 2 : left;
      for (const p of parts) {
        const w = width(p, pt);
        runs.push({ ...p, x, y, size: pt, width: w });
        x += w;
      }
    }
    function row(parts: Span[], tail = "", pt = size) {
      y -= pt + 1.8;
      const right = tail ? width({ text: tail }, size) : 0;
      const end = tail ? 568 - right : 576;
      const length = parts.reduce((n, p) => n + width(p, pt), 0);
      if (length > end - 36 && tail) {
        line(parts, pt);
        y -= size + 1.8;
      } else line(parts, pt, 36, end);
      if (tail) line([{ text: tail }], size, 576 - right);
    }
    function section(text: string) {
      y -= size + gap;
      line([{ text, bold: true }], size);
      rules.push(y - 3.5);
      y -= 1.6;
    }
    function paragraph(
      value: string,
      tools: string[] = [],
      bullet = true,
      heavy = false,
    ) {
      const text = clean(value);
      if (!text) return;
      const start = bullet ? 54 : 36;
      if (bullet) bullets.push(y - size - 1.8);
      const words = text.split(" ");
      const emphasized = new Set<number>();
      for (const tool of tools.filter(Boolean)) {
        const terms = tool.toLowerCase().split(/\s+/);
        for (let i = 0; i < words.length; i++) {
          if (
            terms.every(
              (t, k) =>
                words[i + k]
                  ?.toLowerCase()
                  .replace(/^[([]|[.,;:)\]]+$/g, "") === t,
            )
          )
            terms.forEach((_, k) => emphasized.add(i + k));
        }
      }
      let parts: Span[] = [],
        used = 0;
      function flush() {
        y -= size + 1.8;
        const spans: Span[] = [];
        for (const part of parts) {
          const prev = spans.at(-1);
          if (prev && (!!part.bold === !!prev.bold || part.text === " "))
            prev.text += part.text;
          else spans.push({ ...part });
        }
        line(spans, size, start);
        parts = [];
        used = 0;
      }
      for (const [i, word] of words.entries()) {
        const strong =
          heavy || emphasized.has(i) || /^\d+(?:[.,]\d+)*[%+]/.test(word);
        const token = { text: word, bold: strong };
        const w = width(token, size);
        if (used && used + width({ text: " " }, size) + w > 576 - start - 0.25)
          flush();
        if (parts.length) {
          parts.push({ text: " " });
          used += width({ text: " " }, size);
        }
        parts.push(token);
        used += w;
      }
      if (parts.length) flush();
    }
    line([{ text: clean(profile.full_name), bold: true }], 14, 36, 576, true);
    const contacts: Span[] = [
      { text: profile.email },
      ...(profile.phone ? [{ text: profile.phone }] : []),
    ];
    for (const l of profile.links) {
      const v = link(l.url);
      if (v) contacts.push(v);
    }
    const header = contacts.flatMap((p, i) =>
      i ? [{ text: "  •  " }, p] : [p],
    );
    y -= 13;
    const contactSize = Math.min(
      10,
      540 / header.reduce((n, p) => n + width(p, 1), 0),
    );
    if (contactSize >= 9) line(header, contactSize, 36, 576, true);
    else {
      let group: Span[] = [];
      for (const item of contacts) {
        const next = group.length
          ? [...group, { text: "  •  " }, item]
          : [item];
        if (next.reduce((n, p) => n + width(p, 9), 0) > 540) {
          line(group, 9, 36, 576, true);
          y -= 11;
          group = [item];
        } else group = next;
      }
      line(group, 9, 36, 576, true);
    }
    if (draft.summary) {
      section("SUMMARY");
      paragraph(draft.summary, [], false);
    }
    if (draft.education.length) section("EDUCATION");
    for (const e of draft.education) {
      row([{ text: e.school, bold: true }], e.gradDate);
      const degree = [e.degree, e.field]
        .filter(Boolean)
        .join(e.degree && e.field ? " in " : "");
      row([
        { text: degree, bold: true },
        ...(e.gpa
          ? [
              { text: ", GPA: " },
              { text: e.gpa.replace(/^gpa:?\s*/i, ""), bold: true },
            ]
          : []),
      ]);
      for (const h of e.highlights) paragraph(h, [], false);
    }
    for (const kind of ["work", "projects", "leadership"]) {
      const rows =
        kind === "projects"
          ? draft.projects
          : draft.experiences
              .filter((e) => (e.kind ?? "work") === kind)
              .sort(
                (a, b) =>
                  profile.experiences.findIndex((e) => e.id === a.sourceId) -
                  profile.experiences.findIndex((e) => e.id === b.sourceId),
              );
      if (rows.length)
        section(
          kind === "work"
            ? "WORK EXPERIENCE"
            : kind === "projects"
              ? "PROJECTS"
              : "UNIVERSITY LEADERSHIP",
        );
      for (const e of rows) {
        if ("company" in e) {
          row([{ text: e.role, bold: true }], e.dates, size + 1);
          row([{ text: e.company }], e.location);
        } else {
          const v = link(e.url);
          row(
            [
              { text: e.name + (v ? ": " : ""), bold: true },
              ...(v ? [v] : []),
              ...(e.role ? [{ text: " – " + e.role }] : []),
            ],
            e.dates,
          );
        }
        for (const b of e.bullets) paragraph(b, e.tools);
      }
    }
    if (draft.certifications.length) section("CERTIFICATIONS");
    for (const c of draft.certifications)
      row([{ text: [c.name, c.issuer].filter(Boolean).join(", ") }], c.date);
    if (draft.skills.length) section("SKILLS & INTERESTS");
    for (const g of draft.skills)
      paragraph(
        (g.category ? g.category + ": " : "") +
          g.items.join(/awards/i.test(g.category) ? " • " : ", "),
      );
    return y >= 36 ? { runs, rules, bullets } : null;
  }
  for (let pass = 0; pass < 70; pass++) {
    for (const [size, gap] of [
      [9.5, 11],
      [9, 11],
      [9, 7],
    ]) {
      const fit = measure(size, gap);
      if (!fit) continue;
      const text = fit.runs
        .map((l) => l.text)
        .join("")
        .toLowerCase();
      draft.matchedKeywords = draft.matchedKeywords.filter((k) =>
        text.includes(k.toLowerCase()),
      );
      for (const l of fit.runs) {
        if (!l.text) continue;
        if ([...l.text].some((c) => !supported.has(c.codePointAt(0)!)))
          throw Error("Unsupported character");
        const color = l.url ? rgb(0, 0.2, 0.75) : rgb(0, 0, 0);
        page.drawText(l.text, {
          x: l.x,
          y: l.y,
          font: l.bold ? bold : normal,
          size: l.size,
          color,
        });
        if (l.url) {
          page.drawLine({
            start: { x: l.x, y: l.y - 1.3 },
            end: { x: l.x + l.width, y: l.y - 1.3 },
            thickness: 0.4,
            color,
          });
          page.node.addAnnot(
            doc.context.register(
              doc.context.obj({
                Type: "Annot",
                Subtype: "Link",
                Rect: [l.x, l.y - 2, l.x + l.width, l.y + l.size],
                Border: [0, 0, 0],
                A: {
                  Type: "Action",
                  S: PDFName.of("URI"),
                  URI: PDFString.of(l.url),
                },
              }),
            ),
          );
        }
      }
      for (const y of fit.rules)
        page.drawLine({
          start: { x: 36, y },
          end: { x: 576, y },
          thickness: 0.8,
        });
      for (const y of fit.bullets)
        page.drawRectangle({ x: 36, y: y + 2, width: 2.4, height: 2.4 });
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
