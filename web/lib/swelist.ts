import { allowedEmploymentType } from "./entryRules.mjs";
import { targetTitle, exceedsEntryRequirements } from "./entryRules.mjs";
import { effectiveMinSalary } from "./colSalary.mjs";
import { isDefenseJob } from "./defenseFilter.mjs";

export type NewsJob = {
  id: string;
  company: string;
  role: string;
  location: string;
  skills: string[];
  subtitles?: string[];
  description?: string;
  requirements: string;
  entry: boolean;
  max: number | null;
  min: number | null;
  posted: string;
};
const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export async function fetchListing(id: string): Promise<NewsJob | null> {
  if (!idPattern.test(id)) throw Error("Invalid public listing");
  const base = "https://simplify.jobs/p/" + id;
  const init = {
    redirect: "manual" as const,
    signal: AbortSignal.timeout(9500),
  };
  let r = await fetch(base, init);
  if ([301, 302, 307, 308].includes(r.status)) {
    const u = new URL(r.headers.get("location") ?? "", base);
    if (
      u.origin !== "https://simplify.jobs" ||
      !u.pathname.startsWith("/p/" + id + "/")
    )
      throw Error("Unexpected destination");
    r = await fetch(u.origin + u.pathname, init);
  }
  if ([404, 410].includes(r.status)) return null;
  if (!r.ok) throw Error("Posting unavailable");
  const text = await r.text();
  const j = JSON.parse(
    text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1] ??
      "",
  ).props.pageProps.jobPosting;
  if (j.id !== id || !j.active || j.archive || j.visible === false) return null;
  const schema = JSON.parse(
    text.match(
      /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
    )?.[1] ?? "{}",
  );
  if (!allowedEmploymentType(schema.employmentType)) return null;
  const location = j.locations
    .filter((x: { country: string }) => x.country === "United States")
    .map((x: { value: string }) => x.value)
    .join(" · ")
    .slice(0, 220);
  if (!location) return null;
  const range =
    schema.baseSalary?.currency === "USD" &&
    schema.baseSalary.value?.unitText === "YEAR"
      ? schema.baseSalary.value
      : null;
  const requirements = [
    ...(Array.isArray(j.responsibilities) ? j.responsibilities : []),
    ...(j.requirements ?? []),
  ]
    .join(" ")
    .slice(0, 12000);
  return {
    id,
    company: j.job.company.name,
    role: j.title,
    subtitles: Array.isArray(j.subtitles)
      ? j.subtitles.filter((v: unknown) => typeof v === "string")
      : [],
    location,
    entry: !!(j.entry_level || j.junior),
    skills: (j.skills ?? [])
      .map((s: { name: string }) => s.name)
      .filter(Boolean)
      .slice(0, 50),
    description:
      typeof schema.description === "string"
        ? schema.description
            .replace(/<[^>]+>/g, " ")
            .replace(/&nbsp;/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 12000)
        : "",
    requirements,
    max: range?.maxValue ?? range?.value ?? null,
    min: range?.minValue ?? range?.value ?? null,
    posted: schema.datePosted,
  };
}
export function assess(
  job: NewsJob,
  minimum: number,
  excluded: string[] = [],
  policy: { defense?: boolean; graduated?: boolean } = {},
) {
  const { company, role, requirements, location } = job;
  if (
    !job.entry ||
    !requirements ||
    !location ||
    !company ||
    !role ||
    !targetTitle(role, "both", [job.description, requirements].join(" ")) ||
    exceedsEntryRequirements(role, requirements) ||
    (job.max !== null && job.max < effectiveMinSalary(location, minimum)) ||
    excluded.some(
      (x) =>
        x.trim() &&
        (company + " " + role + " " + requirements)
          .toLowerCase()
          .includes(x.toLowerCase().trim()),
    )
  )
    return null;
  if (policy.defense !== true && isDefenseJob(job)) return null;
  if (
    policy.graduated === false &&
    /completed within the past|already graduated/i.test(requirements)
  )
    return null;
  return {
    company,
    role,
    location,
    pending: true,
    min: job.min,
    max: job.max,
    posted: job.posted,
  };
}
export type Match = NonNullable<ReturnType<typeof assess>>;
