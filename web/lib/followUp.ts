import type { CareerApplication } from "./career";

type Application = Pick<
  CareerApplication,
  "company" | "role" | "status" | "applied_at"
>;
const line = (value: string) => value.replace(/[\r\n\t]+/g, " ").trim();

export function followUpDraft(app: Application, fullName: string) {
  const company = line(app.company);
  const role = line(app.role);
  const applied = Date.parse(app.applied_at ?? "");
  const date = Number.isFinite(applied)
    ? " on " +
      new Date(applied).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        timeZone: "America/New_York",
      })
    : "";
  const opening =
    app.status === "Interview"
      ? `Thank you for considering me for the ${role} role at ${company}. I’m still very interested and wanted to check in about the interview process.`
      : app.status === "Assessment"
        ? `I’m following up on the assessment stage for the ${role} role at ${company}. I’m still very interested in the position.`
        : `I applied for the ${role} position at ${company}${date} and wanted to follow up. I’m still very interested in the role.`;
  return {
    subject: `Following up on my ${role} application at ${company}`,
    body: [
      "Hello,",
      opening,
      "Do you have an updated timeline for next steps? I’d be happy to provide any additional information.",
      "Thank you for your time," +
        (line(fullName) ? "\n" + line(fullName) : ""),
    ].join("\n\n"),
  };
}

export function contactAddress(value: string) {
  const address = value.trim();
  if (!/^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(address)) return "";
  if (
    /no[._-]?reply|do[._-]?not[._-]?reply|donotreply|mailer[._-]?daemon|notifications?@|bounce[s]?@|automated@/i.test(
      address,
    )
  )
    return "";
  return address;
}

export function composeLink(to: string, subject: string, body: string) {
  const url = new URL("https://mail.google.com/mail/");
  url.searchParams.set("view", "cm");
  url.searchParams.set("fs", "1");
  if (to) {
    const address = contactAddress(to);
    if (!address) return null;
    url.searchParams.set("to", address);
  }
  url.searchParams.set("su", line(subject));
  url.searchParams.set("body", body);
  return url.href;
}

export function linkedinOutreachLinks(company: string, role: string) {
  const cleanCompany = line(company).replace(/["()]/g, "");
  const cleanRole = line(role)
    .replace(/\b(?:id|req(?:uisition)?)\s*[:#-]?\s*\d{4,}\b/gi, "")
    .replace(/["()]/g, "")
    .replace(/\s+[-–—]\s*$/, "")
    .trim();
  const make = (keywords: string) => {
    const url = new URL("https://www.linkedin.com/search/results/people/");
    url.searchParams.set("keywords", keywords);
    return url.href;
  };
  return {
    recruiter: make(
      `"${cleanCompany}" (recruiter OR "talent acquisition" OR "university recruiter")`,
    ),
    hiringManager: make(
      `"${cleanCompany}" ("hiring manager" OR manager OR lead) ${cleanRole}`.trim(),
    ),
  };
}
