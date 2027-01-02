import type { NextApiRequest, NextApiResponse } from "next";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).end();
  }

  const checkDb = req.query.db === "1";
  if (!checkDb) {
    return res.status(200).json({ status: "ok" });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !apikey) {
    return res.status(503).json({ status: "unavailable" });
  }

  try {
    const resp = await fetch(`${url}/auth/v1/health`, {
      method: "GET",
      headers: { apikey },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) {
      return res.status(503).json({ status: "degraded" });
    }
    return res.status(200).json({ status: "ok" });
  } catch {
    return res.status(503).json({ status: "unavailable" });
  }
}
