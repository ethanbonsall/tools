import type { Listing } from "./jobFeeds";
import type { DiscoveredJob, TargetingPrefs } from "./career";

export type DiscoveryInput = {
  employerBlocks?: string[];
  newsletter?: NewsletterRow[];
  region: "us" | "local_remote" | "local";
  focus: "both" | "data" | "software";
  targeting: TargetingPrefs;
  skills: { items: string[] }[];
  started: string;
  existing: Known[];
  recent: Known[];
};
type Known = Pick<Listing, "company" | "role"> & {
  externalId?: string | null;
  url?: string | null;
};
export const DAY = 86_400_000;
const clean = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const companyKey = (v: string) =>
  clean(v).replace(/ (inc|llc|corp|corporation|ltd|incorporated)$/, "");
const name = (j: Known) =>
  companyKey(j.company) +
  "|" +
  clean(j.role)
    .replace(/\b(?:new grad(?:uate)?|entry level|early career|20\d\d)\b/g, "")
    .replace(/ +/g, " ")
    .trim();

function link(value: string) {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !url.hostname.includes(".") ||
      /^(?:\d+\.)+\d+$/.test(url.hostname) ||
      url.hostname.endsWith(".local")
    )
      return "";
    url.hash = "";
    for (const k of [...url.searchParams.keys()])
      if (/^(utm_|ref$|source$|gh_src$|lever-source$)/i.test(k))
        url.searchParams.delete(k);
    url.searchParams.sort();
    return url.href;
  } catch {
    return "";
  }
}

const states =
  /\b(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b/;
const domestic =
  /\b(?:united states|usa|us|nyc|sf|bay area|san francisco|new york|chicago|seattle|los angeles|austin|boston|denver|atlanta|pittsburgh|washington dc|california|illinois|texas|massachusetts|florida|san jose|san diego|dallas|philadelphia|arlington|houston|miami|portland|palo alto|bellevue|redmond|mountain view)\b/i;
const software =
  /\b(?:software|swe|sde|full[ -]?stack|back[ -]?end|front[ -]?end|web developer|ios engineer|android engineer|platform engineer|cloud engineer|devops|site reliability)\b/i;
const data =
  /\b(?:data (?:science|scientist|engineer(?:ing)?|analy\w*|developer)|machine learning|ml|ai|artificial intelligence|analytics|business intelligence|bi analyst|applied scientist|quantitative (?:developer|analyst))\b/i;
const senior =
  /\b(?:sr|senior|lead|staff|principal|director|manager|head of|architect|iii|iv|intern(?:ship)?|co[- ]?op|ph\.?d|part[- ]time|contract(?:or)?|fellowship)\b/i;
const entry =
  /\b(?:jr|junior|entry[- ]level|early career|new (?:college )?grad(?:uate)?|university grad(?:uate)?|associate|graduate|campus|engineer (?:i|1)|analyst (?:i|1)|scientist (?:i|1)|developer (?:i|1))\b/i;
const tooExperienced =
  /\b(?:[3-9]|[1-9]\d|three|four|five|six|seven|eight|nine|ten)\+?\s*(?:years?|yrs?)\b(?: of)?(?: relevant| professional| industry| work| software| development| engineering){0,3} experience/i;
const doctorate =
  /\b(?:ph\.?d\.?|doctorate)\s+(?:is )?(?:mandatory|required)|\brequires? (?:an? )?(?:ph\.?d|doctorate)/i;

export function shortlist(
  listings: Listing[],
  input: DiscoveryInput,
): DiscoveredJob[] {
  const end = Date.parse(input.started);
  const prefs = input.targeting;
  const skills = [
    ...new Set(
      input.skills
        .flatMap((g) => g.items || [])
        .filter((s) => typeof s === "string" && s.length > 1),
    ),
  ];
  const blocked = employerGuard([
    ...(input.employerBlocks ?? []),
    ...(prefs.excludedCompanies ?? []),
  ]);

  const candidates: DiscoveredJob[] = [];
  for (const j of listings) {
    const { role, company, location, description } = j;
    const at = Date.parse(j.postedAt);
    if (
      !Number.isFinite(at) ||
      at > end ||
      at <= end - 3 * DAY ||
      !role ||
      !company ||
      !location ||
      j.externalId.length > 240 ||
      role.length > 180 ||
      company.length > 180
    )
      continue;
    const url = link(j.url);
    if (
      !url ||
      blocked(j) ||
      url.length > 2048 ||
      senior.test(role) ||
      doctorate.test(description) ||
      tooExperienced.test(
        (role + " " + description).replace(/\b[012]\s*(?:-|–|to)\s*\d+/gi, "2"),
      )
    )
      continue;
    const isData = data.test(role),
      isSoftware = software.test(role);
    if (
      !(
        (isData && input.focus !== "software") ||
        (isSoftware && input.focus !== "data")
      ) ||
      /\b(?:tutor|trainer|annotator|annotation|sales|marketing|recruiter|technician)\b/i.test(
        role,
      )
    )
      continue;
    const curated = j.source === "Simplify" || j.source === "New Grad 2027";
    if (
      !curated &&
      !entry.test(role) &&
      !/(?:[012]\+? years? (?:of )?(?:professional )?experience|new grads? welcome|entry[- ]level)/i.test(
        description,
      )
    )
      continue;
    if (
      (prefs.excludedCompanies ?? []).some(
        (c) =>
          c.trim() && company.toLowerCase().includes(c.trim().toLowerCase()),
      ) ||
      (prefs.excludedKeywords ?? []).some(
        (k) =>
          k.trim() &&
          (role + " " + description)
            .toLowerCase()
            .includes(k.trim().toLowerCase()),
      )
    )
      continue;
    const places = location
      .split(/ · |;|\s+\/\s+/)
      .filter((p) => domestic.test(p) || states.test(p));
    if (!places.length) continue;
    const local = (prefs.locations ?? []).some(
      (l) =>
        l.trim() &&
        places.some((p) => p.toLowerCase().includes(l.trim().toLowerCase())),
    );
    const remote =
      /remote/i.test(places.join(" ")) || j.remoteType === "Remote";
    if (
      input.region !== "us" &&
      !local &&
      !(input.region === "local_remote" && remote)
    )
      continue;
    const range = description.match(
      /\$([\d,]+)(k)?\s*(?:-|–|—|to)\s*\$?([\d,]+)(k)?\b/i,
    );
    const dollars = (v: string, k?: string) =>
      Number(v.replaceAll(",", "")) * (k ? 1000 : 1);
    const hi = range ? dollars(range[3], range[4]) : 0;
    const salaryMax = j.salaryMax ?? (hi >= 25000 ? hi : null);
    const salaryMin =
      j.salaryMin ??
      (range && hi >= 25000 ? dollars(range[1], range[2] || range[4]) : null);
    if (
      salaryMax !== null &&
      prefs.salaryMin !== null &&
      j.salaryCurrency === "USD" &&
      salaryMax < prefs.salaryMin
    )
      continue;
    const text = " " + clean(role + " " + description) + " ";
    const matches = skills.filter(
      (s) => clean(s).length > 1 && text.includes(" " + clean(s) + " "),
    );
    const titleMatch = (prefs.targetTitles ?? []).some(
      (t) => t.trim() && clean(role).includes(clean(t)),
    );
    const score = Math.min(
      100,
      60 +
        (local ? 20 : remote ? 6 : 0) +
        (entry.test(role) ? 8 : 0) +
        (titleMatch ? 6 : 0) +
        Math.min(18, matches.length * 3) +
        (salaryMax ? 4 : 0),
    );
    if (score < 70) continue;
    const reasons = [
      local ? "Preferred location" : remote ? "US remote" : "US",
      entry.test(role)
        ? "Early career"
        : curated
          ? "New-grad feed"
          : "Entry-level requirements",
    ];
    if (matches.length) reasons.push(...matches.slice(0, 3));
    if (!description) reasons.push("Check requirements");
    candidates.push({
      ...j,
      url,
      location: places.join(" · ").slice(0, 180),
      salaryMin,
      salaryMax,
      fitScore: score,
      fitReasons: reasons,
      excluded: false,
    });
  }
  for (const job of newsletterJobs(input.newsletter ?? [], end)) {
    if (!blocked(job)) candidates.push(job);
  }
  const known = new Set<string>();
  function duplicate(j: Known) {
    const keys = [name(j), j.externalId, j.url && link(j.url)].filter(
      Boolean,
    ) as string[];
    const seen = keys.some((k) => known.has(k));
    keys.forEach((k) => known.add(k));
    return seen;
  }
  [...input.existing, ...input.recent].forEach(duplicate);
  return candidates
    .sort(
      (a, b) =>
        b.fitScore - a.fitScore ||
        Number(!!b.description) - Number(!!a.description) ||
        Date.parse(b.postedAt) - Date.parse(a.postedAt),
    )
    .filter((j) => !duplicate(j))
    .slice(0, 10);
}

// Keep restricted employer names in the owner's database, never in the public bundle.
export function employerGuard(blocks: string[]) {
  const norm = (text: string) =>
    text
      .normalize("NFKD")
      .replace(/[\p{M}\p{Cf}]/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const keys = [...new Set(blocks.map(norm).filter(Boolean))].map((key) => ({
    key: " " + key + " ",
    compact: key.replaceAll(" ", ""),
  }));
  return (job: {
    company: string;
    role?: string;
    url?: string;
    description?: string;
  }) => {
    if (!keys.length) return false;
    const company = norm(job.company || "");
    if (
      !company ||
      /^(confidential|unknown|undisclosed|private company|stealth)( |$)/.test(
        company,
      )
    )
      return true;
    let url = job.url || "";
    try {
      url = decodeURIComponent(url);
      if (/%[a-f0-9]{2}/i.test(url)) url = decodeURIComponent(url);
    } catch {
      return true;
    }
    const identity = norm(company + " " + url);
    const companyId = company.replaceAll(" ", "");
    const words =
      " " +
      identity +
      " " +
      norm((job.role || "") + " " + (job.description || "")) +
      " ";
    const flat = identity.replaceAll(" ", "");
    const text = words.replaceAll(" ", "");
    return keys.some(
      ({ key, compact }) =>
        words.includes(key) ||
        (compact.length >= 8 && text.includes(compact)) ||
        (compact.length >= 3 &&
          compact.length < 5 &&
          words.includes(" " + compact.split("").join(" ") + " ")) ||
        (compact.length >= 5 &&
          (flat.includes(compact) || companyId.startsWith(compact))) ||
        (compact.length >= 3 && companyId === compact),
    );
  };
}

export function newsKey(company: string, role: string) {
  return (company + "|" + role)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9|]/g, "");
}

export type NewsletterRow = {
  listing_id: string;
  received: string;
  details: import("./swelist").Match | null;
};

export function newsletterJobs(
  rows: NewsletterRow[],
  now: number,
): DiscoveredJob[] {
  return rows.flatMap(({ listing_id, received, details: d }) => {
    if (
      !d ||
      !(d.score >= 70 && d.score <= 100) ||
      !/^[a-f0-9-]{36}$/i.test(listing_id)
    )
      return [];
    const postedAt = d.posted || received;
    const age = now - Date.parse(postedAt);
    if (!(age >= 0 && age < 3 * DAY)) return [];
    return [
      {
        externalId: "Simplify:" + listing_id,
        source: "Simplify" as const,
        url: "https://simplify.jobs/p/" + listing_id,
        company: d.company,
        role: d.role,
        location: d.location,
        postedAt,
        description: "",
        remoteType: /remote/i.test(d.location) ? "Remote" : "",
        fitScore: d.score,
        fitReasons: ["SWEList", ...d.matched],
        salaryMin: d.min,
        salaryMax: d.max,
        salaryCurrency: "USD",
        excluded: false,
      },
    ];
  });
}

export function mergeOpenings(
  jobs: DiscoveredJob[],
  existing: Known[],
  now: number,
) {
  const seen = new Set<string>();
  function fresh(job: Known) {
    const keys = [name(job), job.externalId, job.url && link(job.url)].filter(
      Boolean,
    ) as string[];
    // A second record for the same application may supply a different feed ID
    // or posting URL. Remember those too so the listing cannot reappear.
    const duplicate = keys.some((key) => seen.has(key));
    keys.forEach((key) => seen.add(key));
    return !duplicate;
  }
  existing.forEach(fresh);
  return jobs
    .filter(
      (j) =>
        j.fitScore >= 70 &&
        !j.excluded &&
        (!j.postedAt ||
          (Date.parse(j.postedAt) <= now &&
            Date.parse(j.postedAt) > now - 3 * DAY)) &&
        fresh(j),
    )
    .sort(
      (a, b) =>
        b.fitScore - a.fitScore ||
        Date.parse(b.postedAt) - Date.parse(a.postedAt),
    );
}
