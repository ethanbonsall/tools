import { allowRequest } from "@/lib/rateLimit.mjs";
import type { NextApiRequest, NextApiResponse } from "next";
import { statusFromSubject } from "@/lib/mailMatch";
import { z } from "@/lib/validation.mjs";

const id = z.string().regex(/^[a-f0-9]{1,32}$/);
const event = z.strictObject({
  id,
  thread: id,
  at: z.iso.datetime(),
  subject: z.string().max(200),
  company: z.string().max(180),
  role: z.string().max(180),
  stage: z
    .enum(["Applied", "Interview", "Assessment", "Rejected", "Offer"])
    .nullable(),
  clear: z.boolean(),
});
const batch = z.strictObject({
  key: z.string().regex(/^[a-f0-9-]{36}:[a-f0-9-]{72}$/),
  events: z.array(event).max(200).nullable(),
});
export const config = { api: { bodyParser: { sizeLimit: "768kb" } } };

export default async function jobs(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (
    req.method !== "POST" ||
    !req.headers["content-type"]?.startsWith("application/json")
  )
    return res.status(405).end();
  if (!(await allowRequest(req, res, "mail"))) return;
  const parsed = batch.safeParse(req.body);
  if (!parsed.success) return res.status(400).end();
  if (!(await allowRequest(req, res, "mail", parsed.data.key))) return;
  try {
    const result = await fetch(
      process.env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/rpc/ingest_career_mail",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(18000),
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_key: parsed.data.key,
          p_events:
            parsed.data.events?.map((event) => ({
              ...event,
              stage: statusFromSubject(event.subject, event.stage),
            })) ?? null,
        }),
      },
    );
    if (!result.ok) return res.status(503).end();
    return res.status((await result.json()) === true ? 200 : 403).end();
  } catch {
    return res.status(503).end();
  }
}
