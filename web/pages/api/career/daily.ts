import { dailyResumes, type ResumeRequest } from "@/lib/dailyResumes";
import type { NextApiRequest, NextApiResponse } from "next";
import { DAY, shortlist, type DiscoveryInput } from "@/lib/dailyDiscovery";
import {
  repos,
  fetchRepo,
  fetchBoard,
  type Repo,
  type Listing,
} from "@/lib/jobFeeds";
import type { BoardSource } from "@/lib/career";

export const config = {
  maxDuration: 60,
  api: { bodyParser: { sizeLimit: "1kb" } },
};
const defaults: BoardSource[] = [
  { kind: "greenhouse", slug: "imc", label: "IMC" },
  { kind: "greenhouse", slug: "optiverus", label: "Optiver" },
  { kind: "greenhouse", slug: "affirm", label: "Affirm" },
  { kind: "greenhouse", slug: "stripe", label: "Stripe" },
  { kind: "lever", slug: "zoox", label: "Zoox" },
  { kind: "lever", slug: "palantir", label: "Palantir" },
  { kind: "ashby", slug: "Notion" },
  { kind: "ashby", slug: "ramp", label: "Ramp" },
];
async function exchange(ticket: string, result: unknown) {
  const response = await fetch(
    process.env.NEXT_PUBLIC_SUPABASE_URL +
      "/rest/v1/rpc/exchange_daily_discovery",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_ticket: ticket, p_result: result }),
    },
  );
  if (!response.ok) throw Error("Discovery unavailable");
  return response.json();
}
export default async function daily(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  const ticket = req.body?.ticket;
  if (
    req.method !== "POST" ||
    typeof ticket !== "string" ||
    !/^[a-f0-9-]{72}$/.test(ticket)
  )
    return res.status(403).end();
  try {
    const input: DiscoveryInput | ResumeRequest | null = await exchange(ticket, null);
    if (!input) return res.status(403).end();
    if ("kind" in input) {
      const result = await dailyResumes(input);
      const saved = await exchange(ticket, result);
      return res.status(saved === true ? 204 : 409).end();
    }
    const since = Date.parse(input.started) - 3 * DAY;
    const feeds = new Map<string, Promise<Listing[]>>();
    for (const repo of Object.keys(repos) as Repo[])
      feeds.set(repo, fetchRepo(repo, since));
    for (const board of [
      ...defaults,
      ...(input.targeting.boards ?? []).slice(0, 12),
    ]) {
      const key = board.kind + ":" + board.slug;
      if (!feeds.has(key)) feeds.set(key, fetchBoard(board));
    }
    const errors: string[] = [];
    const batches = await Promise.all(
      [...feeds].map(async ([key, task]) => {
        try {
          return (await task).filter((j) => Date.parse(j.postedAt) > since);
        } catch {
          errors.push(key);
          return [];
        }
      }),
    );
    const jobs = shortlist(batches.flat(), input);
    const saved = await exchange(ticket, {
      errors,
      jobs,
      sources: feeds.size - errors.length,
    });
    return res.status(saved === true ? 204 : 409).end();
  } catch {
    return res.status(503).end();
  }
}
