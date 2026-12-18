export type NewsJob = {
  id: string;
  company: string;
  role: string;
  location: string;
  skills: string[];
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
    text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? "",
  ).props.pageProps.jobPosting;
  if (j.id !== id || !j.active || j.archive || j.visible === false) return null;
  const schema = JSON.parse(
    text.match(
      /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
    )?.[1] ?? "{}",
  );
  if (schema.employmentType !== "FULL_TIME") return null;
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
  const requirements = (j.requirements ?? []).join(" ").slice(0, 8000);
  return {
    id,
    company: j.job.company.name,
    role: j.title,
    location,
    entry: !!(j.entry_level || j.junior),
    skills: (j.skills ?? [])
      .map((s: { name: string }) => s.name)
      .filter(Boolean)
      .slice(0, 50),
    requirements,
    max: range?.maxValue ?? range?.value ?? null,
    min: range?.minValue ?? range?.value ?? null,
    posted: schema.datePosted,
  };
}
export function assess(
  job: NewsJob,
  skills: string[],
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
    !/\b(software|developer|full[ -]?stack|front[ -]?end|back[ -]?end|machine learning|data (?:engineer|analyst|scien\w*)|analytics|artificial intelligence|AI|ML|business intelligence)\b/i.test(
      role,
    ) ||
    /\b(senior|staff|lead|manager|director|principal|trainer|internship|intern|resident|phd|iii|iv|expert|architect)\b/i.test(
      role,
    ) ||
    /\b(?:[3-9]|[1-9]\d|three|four|five|six|seven|eight|nine|ten)\+?\s*(?:years?|yrs?)\b/i.test(
      requirements.replace(/\b[012]\s*(?:-|–|to)\s*\d+/gi, "2"),
    ) ||
    (/\b(ph\.?d\.?|doctorate|master[’']?s degree)\b/i.test(requirements) &&
      !/\b(bachelor|undergraduate|b\.?s\.?|equivalent)\b/i.test(
        requirements,
      )) ||
    (job.max !== null && job.max < minimum) ||
    excluded.some(
      (x) =>
        x.trim() &&
        (company + " " + role + " " + requirements)
          .toLowerCase()
          .includes(x.toLowerCase().trim()),
    )
  )
    return null;
  const norm = (v: string) =>
    v
      .trim()
      .toLowerCase()
      .replace(/\.js$/, "")
      .replace(/^amazon web services$/, "aws")
      .replace(/^postgres$/, "postgresql");
  const known = new Set(
    skills
      .flatMap((s) => s.split("/"))
      .map(norm)
      .filter((s) => s.length >= 2),
  );
  if (
    policy.defense === false &&
    /\b(clearance|military|defen[cs]e|department of defense|dod|booz allen|lockheed martin|northrop grumman|general dynamics|raytheon|leidos|oddball)\b/i.test(
      company + " " + requirements,
    )
  )
    return null;
  if (
    policy.graduated === false &&
    /completed within the past|already graduated/i.test(requirements)
  )
    return null;
  if (
    /training large transformer models in a distributed setting/i.test(
      requirements,
    ) &&
    !known.has("distributed training")
  )
    return null;
  if (
    /knowledge of c# or cobol/i.test(requirements) &&
    !known.has("c#") &&
    !known.has("cobol")
  )
    return null;
  const required = new Set(job.skills.map(norm));
  const matches = [...known].filter(
    (k) =>
      required.has(k) ||
      new RegExp(
        "(^|[^a-z0-9])" +
          k.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&") +
          "(?![a-z0-9])",
        "i",
      ).test(requirements),
  );
  if (!matches.length) return null;
  const preferred = /chicago/i.test(location),
    remote = /remote/i.test(location);
  // 30 for a target role, 15 for entry level, 5–10 for location, up to 40 for skills and 5 for pay.
  const score =
    45 +
    (preferred ? 10 : remote ? 8 : 5) +
    Math.min(40, matches.length * 8) +
    (job.max !== null ? 5 : 0);
  if (score < 60) return null;
  return {
    company,
    role,
    location,
    score,
    matched: matches.slice(0, 6),
    min: job.min,
    max: job.max,
    posted: job.posted,
  };
}
export type Match = NonNullable<ReturnType<typeof assess>>;
