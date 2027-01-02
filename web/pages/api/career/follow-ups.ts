import type { NextApiRequest, NextApiResponse } from "next";
import { followUpDraft, linkedinOutreachLinks } from "@/lib/followUp";
import { resumeKey } from "@/lib/resumeAi";
import { z } from "zod";

const candidate = z.object({
  company: z.string(),
  role: z.string(),
  name: z.string().nullable().default(""),
  status: z.enum(["Applied", "Assessment", "Interview"]),
  applied_at: z.string().nullable(),
  message: z.string().regex(/^[a-f0-9]{1,32}$/),
  thread: z.string().regex(/^[a-f0-9]{1,32}$/),
  job_url: z.string().optional().default(""),
  description: z.string().optional().default(""),
});

async function personalizeFollowUps(
  ownerId: string,
  items: z.infer<typeof candidate>[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const apiKey = resumeKey(ownerId);
  if (!apiKey || !items.length || items.length > 10) return out;
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const prompt = [
    "Write concise, warm, professional follow-up emails (70-100 words each) for a job applicant checking in after no response for 7+ days.",
    "STRICT RULES: Never invent skills, metrics, projects, or facts not given below. Never claim to have completed an assessment or interview unless status says so. End with 'Thank you for your time,' and the candidate's name if provided. Return ONLY a JSON array of { message, body }.",
    JSON.stringify(
      items.map((a) => ({
        message: a.message,
        company: a.company,
        role: a.role,
        status: a.status,
        applied_at: a.applied_at,
        name: a.name ?? "",
        description: a.description.slice(0, 500),
      })),
    ),
  ].join("\n\n");
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  message: { type: "string" },
                  body: { type: "string" },
                },
                required: ["message", "body"],
                additionalProperties: false,
              },
            },
            maxOutputTokens: 2000,
          },
        }),
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!resp.ok) return out;
    const payload = (await resp.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const raw = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return out;
    const parsed = z
      .array(z.object({ message: z.string(), body: z.string() }))
      .safeParse(JSON.parse(raw));
    if (!parsed.success) return out;
    const allowed = new Set(items.map((i) => i.message));
    for (const row of parsed.data) {
      const body = row.body.trim();
      if (allowed.has(row.message) && body.length >= 40 && body.length <= 1500)
        out.set(row.message, body);
    }
  } catch {
    // Fall back silently to template drafts.
  }
  return out;
}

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
    const rows = z.array(candidate).parse(data);
    const tailored = await personalizeFollowUps(key.slice(0, 36), rows);
    const drafts = rows.map((app) => {
      const fallback = followUpDraft(app, app.name ?? "");
      return {
        company: app.company,
        role: app.role,
        message: app.message,
        thread: app.thread,
        job_url: app.job_url,
        subject: fallback.subject,
        body: tailored.get(app.message) ?? fallback.body,
        linkedin: linkedinOutreachLinks(app.company, app.role),
      };
    });
    return res.json(drafts);
  } catch (err) {
    console.error("follow-ups error", {
      name: err instanceof Error ? err.name : typeof err,
      message: err instanceof Error ? err.message.slice(0, 300) : String(err),
    });
    return res.status(503).end();
  }
}
