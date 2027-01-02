import type { NextApiRequest, NextApiResponse } from "next";
import { boardEndpoint, readForm } from "@/lib/employerQuestions";
import { requireApiSession } from "@/lib/serverAuth";

export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };

export default async function questions(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (!(await requireApiSession(req, res, "widget"))) return;
  const endpoint = boardEndpoint(req.body?.url);
  if (!endpoint) return res.status(400).end();
  try {
    return res.json(await readForm(req.body.url));
  } catch {
    return res.status(502).end();
  }
}
