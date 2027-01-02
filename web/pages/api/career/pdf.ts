import type { NextApiRequest, NextApiResponse } from "next";
import { requireApiSession } from "@/lib/serverAuth";
import { onePage } from "@/lib/onePage";
import { normalizeProfile } from "@/lib/career";

export const config = { api: { bodyParser: { sizeLimit: "256kb" } } };

export default async function pdf(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireApiSession(req, res, "resumeRead");
  if (!user) return;
  try {
    const { pdf } = await onePage(
      normalizeProfile(req.body?.profile, user.id),
      req.body?.snapshot,
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'attachment; filename="Resume.pdf"');
    res.send(Buffer.from(pdf));
  } catch {
    res.status(422).end();
  }
}
