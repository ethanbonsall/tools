import type { CareerApplication } from "./career";
const words = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const employer = (v: string) =>
  words(v).replace(/ (inc|incorporated|corp|corporation|llc|ltd)$/, "");
const title = (v: string) =>
  words(v)
    .replace(/\b(swe|sde)\b/g, "software engineer")
    .replace(/\b(new grad(uate)?|early career|entry level|20\d\d)\b/g, "")
    .replace(/ +/g, " ")
    .trim();

// Suggestions are review-only. The database separately checks automatic links.
export function suggestApplication(
  item: { company: string; role: string; subject: string },
  apps: CareerApplication[],
) {
  const name = employer(item.company),
    role = title(item.role),
    subject = " " + words(item.subject) + " ";
  const candidates = apps.filter((a) => {
    const org = employer(a.company);
    return (
      org &&
      (org === name || (org.length >= 3 && subject.includes(" " + org + " ")))
    );
  });
  const exact = candidates.filter((a) => role && title(a.role) === role);
  if (exact.length === 1) return exact[0].id;
  if (candidates.length === 1 && !role) return candidates[0].id;
  return null;
}
export function statusFromSubject(subject: string, stage: string | null) {
  return /(?:not (?:been )?selected|application (?:was |has been )?(?:declined|rejected|unsuccessful)|not (?:be )?(?:moving|going|proceeding) forward|no longer (?:under consideration|being considered)|pursu(?:e|ing) other candidates)/i.test(
    subject,
  )
    ? "Rejected"
    : stage;
}
