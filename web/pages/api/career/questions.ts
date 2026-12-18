import type { NextApiRequest, NextApiResponse } from "next";
import { boardEndpoint, employerQuestions } from "@/lib/employerQuestions";
import { requireApiSession } from "@/lib/serverAuth";

export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };

export default async function questions(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (!(await requireApiSession(req, res))) return;
  const endpoint = boardEndpoint(req.body?.url);
  if (!endpoint) return res.status(400).end();
  try {
    const response = await fetch(endpoint, {
      signal: AbortSignal.timeout(4500),
      redirect: "error",
    });
    if (!response.ok) throw Error("Form unavailable");
    return res.json(employerQuestions(await response.json()));
  } catch {
    return res.status(502).end();
  }
}
