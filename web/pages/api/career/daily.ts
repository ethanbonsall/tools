import { allowRequest } from "@/lib/rateLimit.mjs";
import { dailyResumes, type ResumeRequest } from "@/lib/dailyResumes";
import type { NextApiRequest, NextApiResponse } from "next";
import type { DiscoveryInput } from "@/lib/dailyDiscovery";
import { parseReplay } from "@/lib/scanReview";
import { scan } from "@/lib/scanJobs";
export const config = {
  maxDuration: 60,
  api: { bodyParser: { sizeLimit: "192kb" } },
};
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
  if (!(await allowRequest(req, res, "daily"))) return;
  const ticket = req.body?.ticket;
  if (
    req.method !== "POST" ||
    typeof ticket !== "string" ||
    !/^[a-f0-9-]{72}$/.test(ticket)
  )
    return res.status(403).end();
  if (!(await allowRequest(req, res, "daily", ticket))) return;
  try {
    const input: DiscoveryInput | ResumeRequest | null = await exchange(
      ticket,
      null,
    );
    if (!input) return res.status(403).end();
    if ("kind" in input) {
      const result = await dailyResumes(input);
      const saved = await exchange(ticket, result);
      return res.status(saved === true ? 204 : 409).end();
    }
    const saved = await exchange(
      ticket,
      await scan(input, parseReplay(req.body.replay)),
    );
    return res.status(saved === true ? 204 : 409).end();
  } catch {
    return res.status(503).end();
  }
}
