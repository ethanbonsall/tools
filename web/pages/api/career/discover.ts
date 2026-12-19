import type { NextApiRequest, NextApiResponse } from "next";
import {
  normalizeProfile,
  scoreJobFit,
  type BoardSource,
  type DiscoveredJob,
} from "@/lib/career";
import { requireApiSession } from "@/lib/serverAuth";

import { employerGuard } from "@/lib/dailyDiscovery";
import { fetchBoard } from "@/lib/jobFeeds";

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

  const blocked = employerGuard(
    Array.isArray(body.employerBlocks)
      ? body.employerBlocks.filter((s: unknown) => typeof s === "string")
      : [],
  );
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
      if (blocked(item)) continue;
      const fit = scoreJobFit(item, profile);
      if (
        fit.excluded ||
        fit.score < 70 ||
        !(Date.parse(item.postedAt) > Date.now() - 72 * 3600000)
      )
        continue;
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
