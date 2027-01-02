import type { NextApiRequest, NextApiResponse } from "next";
import { followUpDraft } from "@/lib/followUp";
import { z } from "zod";

const candidate = z.object({
  company: z.string(),
  role: z.string(),
  name: z.string().nullable().default(""),
  status: z.enum(["Applied", "Assessment", "Interview"]),
  applied_at: z.string().nullable(),
  message: z.string().regex(/^[a-f0-9]{1,32}$/),
  thread: z.string().regex(/^[a-f0-9]{1,32}$/),
});
export const config = { api: { bodyParser: { sizeLimit: "1kb" } } };
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  res.setHeader("Cache-Control", "private, no-store");
  const key = req.body?.key;
  if (
    req.method !== "POST" ||
    !req.headers["content-type"]?.startsWith("application/json") ||
    typeof key !== "string" ||
    !/^[a-f0-9-]{36}:[a-f0-9-]{72}$/.test(key)
  )
    return res.status(403).end();
  try {
    const response = await fetch(
      process.env.NEXT_PUBLIC_SUPABASE_URL +
        "/rest/v1/rpc/career_followup_candidates",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_key: key }),
      },
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("follow-ups rpc failed", {
        status: response.status,
        detail: detail.slice(0, 300),
      });
      return res.status(503).end();
    }
    const data = await response.json();
    if (data === null) return res.status(403).end();
    const drafts = z
      .array(candidate)
      .parse(data)
      .map((app) => ({
        company: app.company,
        role: app.role,
        message: app.message,
        thread: app.thread,
        body: followUpDraft(app, app.name ?? "").body,
      }));
    return res.json(drafts);
  } catch (err) {
    console.error("follow-ups error", {
      name: err instanceof Error ? err.name : typeof err,
      message: err instanceof Error ? err.message.slice(0, 300) : String(err),
    });
    return res.status(503).end();
  }
}
