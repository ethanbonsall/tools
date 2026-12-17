import type { NextApiRequest, NextApiResponse } from "next";
import {
  normalizeProfile,
  scoreJobFit,
  type BoardSource,
  type DiscoveredJob,
} from "@/lib/career";
import { requireApiSession } from "@/lib/serverAuth";

const SLUG_RE = /^[a-zA-Z0-9_-]{1,80}$/;

function stripHtml(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleFromSlug(slug: string) {
  return slug
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

async function fetchBoard(
  board: BoardSource,
): Promise<Omit<DiscoveredJob, "fitScore" | "fitReasons" | "excluded">[]> {
  if (!SLUG_RE.test(board.slug)) {
    throw new Error(`Invalid board slug: ${board.slug}`);
  }
  const company = board.label?.trim() || titleFromSlug(board.slug);

  if (board.kind === "greenhouse") {
    const resp = await fetch(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.slug)}/jobs?content=true`,
      {
        headers: { Accept: "application/json" },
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
        updated_at?: string;
      }[];
    };
    return (data.jobs ?? []).map((j) => {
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
        postedAt: j.updated_at ?? "",
      };
    });
  }

  const resp = await fetch(
    `https://api.lever.co/v0/postings/${encodeURIComponent(board.slug)}?mode=json`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(9000),
    },
  );
  if (!resp.ok) throw new Error(`Lever ${board.slug}: ${resp.status}`);
  const rows = (await resp.json()) as {
    id: string;
    text?: string;
    categories?: { location?: string; commitment?: string };
    hostedUrl?: string;
    descriptionPlain?: string;
    createdAt?: number;
    salaryRange?: { min?: number; max?: number; currency?: string };
  }[];
  return (Array.isArray(rows) ? rows : []).map((j) => {
    const location = j.categories?.location ?? "";
    return {
      externalId: `lv:${board.slug}:${j.id}`,
      source: "Lever" as const,
      company,
      role: j.text ?? "Untitled role",
      location,
      remoteType: location.toLowerCase().includes("remote") ? "Remote" : "",
      salaryMin:
        typeof j.salaryRange?.min === "number" ? j.salaryRange.min : null,
      salaryMax:
        typeof j.salaryRange?.max === "number" ? j.salaryRange.max : null,
      salaryCurrency: j.salaryRange?.currency || "USD",
      url: j.hostedUrl ?? "",
      description: (j.descriptionPlain ?? "").slice(0, 12000),
      postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : "",
    };
  });
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res);
  if (!user) return;

  const body = req.body ?? {};
  const profile = normalizeProfile(body.profile, user.id);
  const rawBoards: BoardSource[] = Array.isArray(body.boards)
    ? body.boards.slice(0, 12)
    : profile.targeting.boards.slice(0, 12);

  if (!rawBoards.length) {
    return res.json({ jobs: [], errors: [] });
  }

  const results = await Promise.allSettled(
    rawBoards.map((board) => fetchBoard(board)),
  );
  const errors: string[] = [];
  const jobs: DiscoveredJob[] = [];

  results.forEach((result, i) => {
    if (result.status === "rejected") {
      errors.push(`${rawBoards[i].kind}:${rawBoards[i].slug}`);
      return;
    }
    for (const item of result.value) {
      const fit = scoreJobFit(item, profile);
      if (fit.excluded) continue;
      jobs.push({
        ...item,
        fitScore: fit.score,
        fitReasons: fit.reasons,
        excluded: false,
      });
    }
  });

  jobs.sort((a, b) => b.fitScore - a.fitScore);
  return res.json({ jobs: jobs.slice(0, 80), errors });
}
