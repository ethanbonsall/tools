import type { NextApiRequest, NextApiResponse } from "next";
import { normalizeProfile } from "@/lib/career";
import { scan } from "@/lib/scanJobs";
export const config = { maxDuration: 60 };
import { requireApiSession } from "@/lib/serverAuth";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res, "discovery");
  if (!user) return;

  const body = req.body ?? {};
  const profile = normalizeProfile(body.profile, user.id);
  profile.user_id = user.id;
  profile.targeting.boards = profile.targeting.boards.slice(0, 40);
  const employerBlocks = Array.isArray(body.employerBlocks)
    ? body.employerBlocks
        .filter((s: unknown): s is string => typeof s === "string")
        .slice(0, 200)
        .map((s: string) => s.slice(0, 120))
    : [];
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const result = await scan({
      profile,
      employerBlocks,
      started: new Date().toISOString(),
      existing: [],
      recent: [],
      targeting: profile.targeting,
      region: ["local", "local_remote"].includes(body.region)
        ? body.region
        : "us",
      focus: ["software", "data"].includes(body.focus) ? body.focus : "both",
    });
    return res.json(result);
  } catch {
    return res.status(503).end();
  }
}
