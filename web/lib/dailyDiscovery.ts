import {
  lacksResearchEvidence,
  qualificationGap,
  explicitlyPartTime,
  targetTitle,
  exceedsEntryRequirements,
} from "./entryRules.mjs";
import type { Listing } from "./jobFeeds";
import type { CareerProfile, DiscoveredJob, TargetingPrefs } from "./career";
import { effectiveMinSalary } from "./colSalary.mjs";
import { isDefenseJob } from "./defenseFilter.mjs";

export type ScanStats = {
  discovered: number;
  candidates: number;
  read: number;
  eligible: number;
  evaluated: number;
  matched: number;
  recovered: number;
  unattempted: number;
};
export type DiscoveryInput = {
  employerBlocks?: string[];
  newsletter?: NewsletterRow[];
  region: "us" | "local_remote" | "local";
  focus: "both" | "data" | "software";
  targeting: TargetingPrefs;
  profile: import("./career").CareerProfile;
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
  /\b(?:alabama|alaska|arizona|arkansas|colorado|connecticut|delaware|georgia|hawaii|idaho|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|raleigh|charlotte|nashville|madison|minneapolis|phoenix|detroit|columbus|baltimore|indianapolis|united states|usa|us|nyc|sf|bay area|san francisco|new york|chicago|seattle|los angeles|austin|boston|denver|atlanta|pittsburgh|washington dc|california|illinois|texas|massachusetts|florida|san jose|san diego|dallas|philadelphia|arlington|houston|miami|portland|palo alto|bellevue|redmond|mountain view)\b/i;
// Use the same pay decision for incoming records and saved rows whose
// structured pay fields were empty when the original scan ran.
export function eligiblePay(
  j: Pick<
    Listing,
    | "salaryMin"
    | "salaryMax"
    | "salaryCurrency"
    | "description"
    | "remoteType"
    | "location"
  >,
  configuredMin?: number | null,
) {
  // Normalize both USD 165,000 and 165,000 USD before comparing ranges.
  const description = (j.description || "")
    .replace(/\bUSD\s+([\d,]+(?:\.\d{2})?k?)\b/gi, (_, amount) => "$" + amount)
    .replace(
      /\$?\b([\d,]+(?:\.\d{2})?k?)\s+USD\b/gi,
      (_, amount) => "$" + amount,
    );
  const ranges = description.matchAll(
    /\$([\d,]+)(?:\.\d{2})?(k)?\s*(?:\/\s*(?:yr|year)\.?\s*)?(?:-|–|—|to)\s*\$?([\d,]+)(?:\.\d{2})?(k)?\b/gi,
  );
  const dollars = (v: string, k?: string) =>
    Number(v.replaceAll(",", "")) * (k ? 1000 : 1);
  // A bonus range or the first of several pay zones is not a pay ceiling.
  let range: RegExpMatchArray | undefined;
  let hi = 0;
  for (const match of ranges) {
    const start = match.index ?? 0;
    const before = description.slice(Math.max(0, start - 65), start);
    const after = description.slice(
      start + match[0].length,
      start + match[0].length + 24,
    );
    if (
      !/\b(?:salary|pay|base compensation|annual compensation|wages?|what we offer|compensation range|starting compensation)\b/i.test(
        before,
      ) &&
      !/(?:\/\s*(?:yr|year)|annually|per year)/i.test(match[0] + after)
    )
      continue;
    if (
      /\b(?:bonus|equity|stock|relocation)\b[^.]{0,24}$/i.test(before) ||
      /^\s*(?:signing bonus|bonus|equity|per month|\/mo|hourly)/i.test(after)
    )
      continue;
    const upper = dollars(match[3], match[4]);
    if (upper >= 25000 && upper > hi) {
      range = match;
      hi = upper;
    }
  }
  // A single fixed amount at the end of an ATS salary field can be unformatted.
  const fixed = description.match(
    /\bPay Rate\s*\(Salary Range\)\s*:?\s*\$?([1-9]\d{1,2},?\d{3})(?:\.00)?\s*$/i,
  );
  const fixedPay =
    fixed && !hi && dollars(fixed[1]) >= 25000 ? dollars(fixed[1]) : null;
  const salaryMax = j.salaryMax ?? (hi || fixedPay);
  const salaryMin =
    j.salaryMin ?? (range ? dollars(range[1], range[2] || range[4]) : fixedPay);
  const minRequired = effectiveMinSalary(
    j.remoteType === "Remote" ? "Remote" : j.location,
    configuredMin,
  );
  if (
    salaryMax !== null &&
    j.salaryCurrency === "USD" &&
    salaryMax < minRequired
  )
    return null;
  return { salaryMin, salaryMax };
}

export function shortlist(
  listings: Listing[],
  input: DiscoveryInput,
  reject?: (job: Listing, reason: string) => void,
): DiscoveredJob[] {
  const end = Date.parse(input.started);
  const prefs = input.targeting;
  const blocked = employerGuard([
    "Palantir",
    ...(input.employerBlocks ?? []),
    ...(prefs.excludedCompanies ?? []),
  ]);

  const candidates: DiscoveredJob[] = [];
  for (const j of [
    ...listings,
    ...newsletterJobs(input.newsletter ?? [], end),
  ]) {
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
    ) {
      reject?.(j, "invalid_or_expired");
      continue;
    }
    const url = link(j.url);
    const reason = !url || url.length > 2048 ? "url"
      : !targetTitle(role, input.focus, description) ? "title_or_scope"
      : explicitlyPartTime(role, description) ? "part_time"
      : exceedsEntryRequirements(role, description) ? "requirements" : "";
    if (!url || reason) {
      reject?.(j, reason);
      continue;
    }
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
    ) {
      reject?.(j, "excluded_preference");
      continue;
    }
    const places = location
      .split(/ · |;|\s+\/\s+/)
      .filter(
        (p) =>
          domestic.test(p) ||
          states.test(p) ||
          (j.url.startsWith("https://simplify.jobs/p/") && /^remote$/i.test(p)),
      );
    if (!places.length) { reject?.(j, "location"); continue; }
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
    ) {
      reject?.(j, "region");
      continue;
    }
    if (blocked(j)) { reject?.(j, "employer"); continue; }
    if (isDefenseJob(j)) { reject?.(j, "defense"); continue; }
    const pay = eligiblePay(j, prefs.salaryMin);
    if (!pay) { reject?.(j, "salary"); continue; }
    candidates.push({
      ...j,
      url,
      location: places.join(" · ").slice(0, 180),
      ...pay,
      fitScore: 0,
      fitReasons: local ? ["Preferred location"] : [],
      excluded: false,
    });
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
        b.fitReasons.length - a.fitReasons.length ||
        Number(!!b.description) - Number(!!a.description) ||
        Number(b.url.startsWith("https://simplify.jobs/p/")) -
          Number(a.url.startsWith("https://simplify.jobs/p/")) ||
        Date.parse(b.postedAt) - Date.parse(a.postedAt),
    )
    .filter((j) => {
      if (!duplicate(j)) return true;
      reject?.(j, "duplicate_or_tracked");
      return false;
    });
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

// Only compare variants within an already verified listing ID and employer.
export function samePostingTitle(
  role: string,
  listing: { role: string; subtitles?: string[] },
) {
  const normal = (v: string) =>
    clean(v).replace(/\bsoftware development engineer\b/g, "software engineer");
  const expected = normal(role);
  return [
    listing.role,
    [listing.role, ...(listing.subtitles ?? [])].join(" "),
  ].some((v) => normal(v) === expected);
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
  return rows.flatMap(({ listing_id, details: d }) => {
    if (!d || !/^[a-f0-9-]{36}$/i.test(listing_id)) return [];
    const postedAt = d.posted;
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
        fitScore: 0,
        fitReasons: ["SWEList"],
        salaryMin: d.min,
        salaryMax: d.max,
        salaryCurrency: "USD",
        excluded: false,
      },
    ];
  });
}

// Only explicitly requested reviews receive their own window. A normal
// scan never assigns requestedAt or changes the employer's publication date.
export function queueExpiry(
  job: Pick<DiscoveredJob, "postedAt" | "requestedAt">,
  now: number,
) {
  const posted = Date.parse(job.postedAt);
  const requested = Date.parse(job.requestedAt || "");
  return (
    (requested > posted && requested <= now ? requested : posted) + 3 * DAY
  );
}

export function mergeOpenings(
  jobs: DiscoveredJob[],
  existing: Known[],
  now: number,
  configuredMin?: number | null,
  profile?: CareerProfile,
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
    .flatMap((j) => {
      const pay = eligiblePay(j, configuredMin);
      if (!pay) return [];
      return [pay.salaryMax === null ? j : { ...j, ...pay }];
    })
    .filter(
      (j) =>
        j.fitScore >= 70 &&
        !j.excluded &&
        !isDefenseJob(j) &&
        !explicitlyPartTime(j.role, j.description) &&
        !qualificationGap(j.description, profile) &&
        !lacksResearchEvidence(
          j.description || "",
          null,
          j.fitReasons?.filter((r) => r.startsWith("Gap ·")).join(" "),
        ) &&
        Date.parse(j.postedAt) <= now &&
        queueExpiry(j, now) > now &&
        fresh(j),
    )
    .sort(
      (a, b) =>
        b.fitScore - a.fitScore ||
        Number(b.fitReasons?.includes("Preferred location") ?? false) -
          Number(a.fitReasons?.includes("Preferred location") ?? false) ||
        Date.parse(b.postedAt) - Date.parse(a.postedAt),
    );
}
