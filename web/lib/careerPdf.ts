import type { CareerProfile, ResumeSnapshot } from "./career";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeHref(url: string) {
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(
      trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : `https://${trimmed}`,
    );
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

export function renderResumeHtml(
  snapshot: ResumeSnapshot,
  profile: CareerProfile,
) {
  const contactParts = [
    ...[profile.location,profile.phone,profile.email].map(escapeHtml),
    ...profile.links.map((l) => {
      const href = safeHref(l.url);
      const label = escapeHtml(l.label || l.url);
      return href ? `<a href="${escapeHtml(href)}">${label}</a>` : label;
    }),
  ].filter(Boolean);

  const summaryHtml = snapshot.summary.trim()
    ? `<section><h2>Summary</h2><p>${escapeHtml(snapshot.summary)}</p></section>`
    : "";

  const roles = (heading:string,items:ResumeSnapshot["experiences"]) => items.length
    ? `<section><h2>${heading}</h2>${items
        .map(
          (exp) => `
      <div class="item">
        <div class="row">
          <strong>${escapeHtml(exp.role)}</strong>
          <span>${escapeHtml(exp.dates)}</span>
        </div>
        <div class="sub">
          <span>${escapeHtml(exp.company)}</span>
          <span>${escapeHtml(exp.location)}</span>
        </div>
        <ul>${exp.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>
      </div>`,
        )
        .join("")}</section>`
    : "";

  const projectHtml = snapshot.projects.length
    ? `<section><h2>Projects</h2>${snapshot.projects
        .map(
          (proj) => `
      <div class="item">
        <div class="row">
          <strong>${escapeHtml(proj.name)}${proj.role ? ` · ${escapeHtml(proj.role)}` : ""}</strong>
          <span>${escapeHtml(proj.dates)}</span>
        </div>
        ${proj.tools?.length ? `<div class="sub">${proj.tools.map(escapeHtml).join(", ")}</div>` : ""}
        <ul>${proj.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>
      </div>`,
        )
        .join("")}</section>`
    : "";

  const skillsHtml = snapshot.skills.length
    ? `<section><h2>Skills</h2>${snapshot.skills
        .map(
          (g) =>
            `<p class="skill-line"><strong>${escapeHtml(g.category || "Skills")}:</strong> ${g.items.map(escapeHtml).join(", ")}</p>`,
        )
        .join("")}</section>`
    : "";

  const educationHtml = snapshot.education.length
    ? `<section><h2>Education</h2>${snapshot.education
        .map(
          (edu) => `
      <div class="item">
        <div class="row">
          <strong>${escapeHtml(edu.school)}</strong>
          <span>${escapeHtml(edu.gradDate)}</span>
        </div>
        <div class="sub">
          <span>${escapeHtml([edu.degree, edu.field].filter(Boolean).join(" in "))}${edu.gpa ? ` · GPA ${escapeHtml(edu.gpa)}` : ""}</span>
        </div>
      </div>`,
        )
        .join("")}</section>`
    : "";

  const certHtml = snapshot.certifications.length
    ? `<section><h2>Certifications</h2><p class="skill-line">${snapshot.certifications
        .map((c) =>
          escapeHtml([c.name, c.issuer, c.date].filter(Boolean).join(" — ")),
        )
        .join(" · ")}</p></section>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(profile.full_name || "Resume")} - ${escapeHtml(snapshot.targetRole || "Application")}</title>
<style>
  @page { size: letter; margin: 0.48in; }
  * { box-sizing: border-box; }
  body {
    width:7.52in;
    display:flow-root;
    overflow-wrap:anywhere;
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #111827;
    font-size: 10pt;
    line-height: 1.38;
  }
  header { text-align: center; margin-bottom: 10pt; border-bottom: 1px solid #d1d5db; padding-bottom: 7pt; }
  h1 { margin: 0 0 3pt; font-size: 17pt; font-weight: 700; letter-spacing: -0.02em; }
  .contact { font-size: 9pt; color: #374151; }
  .contact a { color: #111827; text-decoration: none; }
  section { margin-top: 9pt; }
  h2 {
    margin: 0 0 4pt;
    font-size: 9.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    border-bottom: 1px solid #e5e7eb;
    padding-bottom: 2pt;
  }
  p { margin: 0 0 4pt; }
  .item { margin-bottom: 6pt; page-break-inside: avoid; }
  .row, .sub { display: flex; justify-content: space-between; gap: 12pt; }
  .sub { font-size: 9pt; color: #4b5563; margin-bottom: 2pt; }
  ul { margin: 2pt 0 0 14pt; padding: 0; }
  li { margin-bottom: 1.5pt; }
  .skill-line { margin-bottom: 2pt; }
  body.compact {line-height:1.18;}
  .compact section {margin-top:5pt}
  .compact .item,.compact header {margin-bottom:3pt}
  .compact ul,.compact h2,.compact li {margin-bottom:1pt}
</style>
</head>
<body>
  <header>
    <h1>${escapeHtml(profile.full_name || "Your Name")}</h1>
    <div class="contact">${contactParts.join(" · ")}</div>
  </header>
  ${summaryHtml}
  ${roles(
    "Experience",
    snapshot.experiences.filter((e) => e.kind !== "leadership"),
  )}
  ${projectHtml}
  ${roles(
    "Leadership",
    snapshot.experiences.filter((e) => e.kind === "leadership"),
  )}
  ${skillsHtml}
  ${educationHtml}
  ${certHtml}
</body>
</html>`;
}

export function openResumePrint(
  snapshot: ResumeSnapshot,
  profile: CareerProfile,
) {
  const html = renderResumeHtml(snapshot, profile);
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "7.54in";
  frame.style.opacity="0";
  frame.style.pointerEvents="none";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.setAttribute("aria-hidden", "true");
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  window.setTimeout(() => {
    // Letter page minus margins, with a few pixels of printer rounding tolerance.
    const fits = () => doc.body.getBoundingClientRect().height <= 958;
    if (!fits()) doc.body.classList.add("compact");
    let removed = 0;
    while (!fits()) {
      const lists = Array.from(doc.querySelectorAll("ul")).filter(
        (list) => list.children.length > 1,
      );
      const longest = lists
        .reverse()
        .sort((a, b) => b.children.length - a.children.length)[0];
      if (!longest) break;
      longest.lastElementChild?.remove();
      removed++;
    }
    if (!fits()) {
      frame.remove();
      window.alert(
        "This version exceeds one page. Shorten the summary or bullets and try again.",
      );
      return;
    }
    if (
      removed &&
      !window.confirm(
        "Fit to one page by leaving out " +
          removed +
          " lower-ranked bullets in this print only? Review the preview before saving.",
      )
    ) {
      frame.remove();
      return;
    }
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => frame.remove(), 1500);
  }, 60);
}
