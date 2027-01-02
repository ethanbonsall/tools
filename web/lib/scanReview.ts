import { z } from "./validation.mjs";
import type { DiscoveredJob } from "./career";
import type { FitReview } from "./jobFit";

// Public text only. Replay entries are never used as URLs or stored as jobs.
const snapshots = z
  .array(
    z.object({
      externalId: z.string().min(1).max(240),
      role: z.string().min(1).max(180),
      description: z.string().min(180).max(12000),
    }),
  )
  .max(12);

export function parseReplay(value: unknown): DiscoveredJob[] {
  const parsed = snapshots.safeParse(value);
  if (!parsed.success) return [];
  return parsed.data.map((row) => ({
    ...row,
    company: "",
    url: "",
    source: "Simplify",
    location: "",
    postedAt: "",
    remoteType: "",
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: "USD",
    fitReasons: [],
    fitScore: 0,
    excluded: true,
  }));
}

// Preserve request order and leave room for counters in the 2 KiB private
// last_scan column, including PostgreSQL's JSON spacing and escaping.
export function compactReviews(
  rows: DiscoveredJob[],
  reviews: Map<string, FitReview>,
) {
  return rows.map(({ externalId }) => {
    const result = reviews.get(externalId);
    if (!result) return null;
    const note = result.note
      .replace(/[^ -~]|["\\]/g, " ")
      .replace(/ +/g, " ")
      .slice(0, 100);
    return [result.score, result.reason, note];
  });
}
