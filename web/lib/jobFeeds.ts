import { allowedEmploymentType } from "./entryRules.mjs";
import type { BoardSource, DiscoveredJob } from "./career";
const SLUG_RE = /^[a-zA-Z0-9_-]{1,80}$/;

export function stripHtml(html: string) {
  return html
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleFromSlug(slug: string) {
  return slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function fetchBoard(
  board: BoardSource,
  since = 0,
): Promise<Omit<DiscoveredJob, "fitScore" | "fitReasons" | "excluded">[]> {
  if (!SLUG_RE.test(board.slug)) {
    throw new Error(`Invalid board slug: ${board.slug}`);
  }
  const company = board.label?.trim() || titleFromSlug(board.slug);

  if (board.kind === "ashby") return fetchAshby(board, company);
  if (board.kind === "greenhouse") {
    const resp = await fetch(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.slug)}/jobs?content=true`,
      {
        headers: { Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(9000),
      },
    );
    if (!resp.ok) throw new Error(`Greenhouse ${board.slug}: ${resp.status}`);
    const data = (await resp.json()) as {
      jobs?: {
        id: number;
        title?: string;
        location?: { name?: string };
        absolute_url?: string;
        content?: string;
        first_published?: string;
        application_deadline?: string;
      }[];
    };
    return (data.jobs ?? [])
      .filter(
        (j) =>
          (!since || Date.parse(j.first_published ?? "") > since) &&
          (!j.application_deadline ||
            Date.parse(j.application_deadline) > Date.now()),
      )
      .map((j) => {
        const location = j.location?.name ?? "";
        return {
          externalId: `gh:${board.slug}:${j.id}`,
          source: "Greenhouse" as const,
          company,
          role: j.title ?? "Untitled role",
          location,
          remoteType: location.toLowerCase().includes("remote") ? "Remote" : "",
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: "USD",
          url: j.absolute_url ?? "",
          description: stripHtml(j.content ?? "").slice(0, 12000),
          postedAt: j.first_published ?? "",
        };
      });
  }

  const resp = await fetch(
    `https://api.lever.co/v0/postings/${encodeURIComponent(board.slug)}?mode=json`,
    {
      headers: { Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    },
  );
  if (!resp.ok) throw new Error(`Lever ${board.slug}: ${resp.status}`);
  const rows = (await resp.json()) as {
    id: string;
    text?: string;
    categories?: { location?: string; commitment?: string };
    lists?: { text?: string; content?: string }[];
    hostedUrl?: string;
    descriptionPlain?: string;
    createdAt?: number;
    salaryRange?: {
      interval?: string;
      min?: number;
      max?: number;
      currency?: string;
    };
  }[];
  return (Array.isArray(rows) ? rows : [])
    .filter((j) => allowedEmploymentType(j.categories?.commitment))
    .map((j) => {
      const location = j.categories?.location ?? "";
      const annual =
        /^(year|yearly|annual|annually)$/i.test(
          j.salaryRange?.interval ?? "year",
        ) && (j.salaryRange?.max ?? j.salaryRange?.min ?? 0) >= 25000;
      return {
        externalId: `lv:${board.slug}:${j.id}`,
        source: "Lever" as const,
        company,
        role: j.text ?? "Untitled role",
        location,
        remoteType: location.toLowerCase().includes("remote") ? "Remote" : "",
        salaryMin:
          annual && typeof j.salaryRange?.min === "number"
            ? j.salaryRange.min
            : null,
        salaryMax:
          annual && typeof j.salaryRange?.max === "number"
            ? j.salaryRange.max
            : null,
        salaryCurrency: j.salaryRange?.currency || "USD",
        url: j.hostedUrl ?? "",
        description: [
          j.descriptionPlain,
          ...(j.lists ?? []).map((l) => stripHtml(l.content ?? "")),
        ]
          .join(" ")
          .slice(0, 12000),
        postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : "",
      };
    });
}

export type Listing = Omit<
  DiscoveredJob,
  "fitScore" | "fitReasons" | "excluded"
>;
type AshbyJob = {
  id: string;
  title: string;
  location: string;
  isRemote: boolean;
  jobUrl: string;
  descriptionPlain: string;
  publishedAt: string;
  isListed: boolean;
  employmentType: string;
  compensation?: { compensationTierSummary?: string };
};
async function fetchAshby(
  board: BoardSource,
  company: string,
): Promise<Listing[]> {
  const r = await fetch(
    "https://api.ashbyhq.com/posting-api/job-board/" +
      encodeURIComponent(board.slug),
    { redirect: "error", signal: AbortSignal.timeout(9000) },
  );
  if (!r.ok) throw Error("Ashby unavailable");
  const data = (await r.json()) as { jobs: AshbyJob[] };
  return data.jobs
    .filter((j) => j.isListed && allowedEmploymentType(j.employmentType))
    .map((j) => ({
      externalId: "ashby:" + j.id,
      source: "Ashby",
      company,
      role: j.title,
      location: j.location,
      remoteType: j.isRemote ? "Remote" : "",
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: "USD",
      url: j.jobUrl,
      description: [j.compensation?.compensationTierSummary, j.descriptionPlain]
        .filter(Boolean)
        .join(" ")
        .slice(0, 12000),
      postedAt: j.publishedAt,
    }));
}

export const repos = {
  Simplify: "SimplifyJobs/New-Grad-Positions/dev",
  "New Grad 2027": "vanshb03/New-Grad-2027/main",
} as const;
export type Repo = keyof typeof repos;
export function parseRepo(
  rows: unknown,
  source: Repo,
  since: number,
): Listing[] {
  if (!Array.isArray(rows) || !rows.length) throw Error("Missing listings");
  const jobs: Listing[] = [];
  for (const row of rows) {
    if (
      !row?.active ||
      row.is_visible === false ||
      !Array.isArray(row.locations) ||
      typeof row.date_posted !== "number" ||
      !Number.isFinite(row.date_posted) ||
      row.date_posted * 1000 < since ||
      row.date_posted > 1e10
    )
      continue;
    if (
      ![row.company_name, row.id, row.title, row.url].every(
        (v) => typeof v === "string" && v.trim(),
      )
    )
      continue;
    const location = row.locations
      .filter((l: unknown) => typeof l === "string")
      .join(" · ");
    jobs.push({
      externalId: source + ":" + row.id,
      source,
      company: row.company_name,
      role: row.title,
      location,
      remoteType: /remote/i.test(location) ? "Remote" : "",
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: "USD",
      url: row.url,
      description: "",
      postedAt: new Date(row.date_posted * 1000).toISOString(),
    });
  }
  return jobs;
}
export async function fetchRepo(source: Repo, since: number) {
  const r = await fetch(
    "https://raw.githubusercontent.com/" +
      repos[source] +
      "/.github/scripts/listings.json",
    { redirect: "error", signal: AbortSignal.timeout(15000) },
  );
  if (!r.ok) throw Error("Feed unavailable");
  return parseRepo(await r.json(), source, since);
}
