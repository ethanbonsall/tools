import type { NextApiRequest, NextApiResponse } from "next";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const access = "__Host-hb-access";

export async function requireApiSession(
  req: NextApiRequest,
  res: NextApiResponse,
): Promise<{ id: string; email?: string } | null> {
  res.setHeader("Cache-Control", "private, no-store");
  const origin = req.headers.origin;
  const allowed =
    origin === "https://" + req.headers.host ||
    (process.env.NODE_ENV !== "production" &&
      origin === "http://" + req.headers.host);
  if (
    req.method !== "POST" ||
    !allowed ||
    req.headers["x-homebase"] !== "1" ||
    !req.headers["content-type"]?.startsWith("application/json")
  ) {
    res.status(403).end();
    return null;
  }

  const token = req.cookies[access];
  if (!token) {
    res.status(401).json({ error: "Sign in required" });
    return null;
  }

  try {
    const identity = await fetch(url + "/auth/v1/user", {
      method: "GET",
      headers: { apikey, Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!identity.ok) {
      res.status(401).json({ error: "Session expired" });
      return null;
    }
    const user = (await identity.json()) as { id: string; email?: string };
    return user;
  } catch {
    res.status(503).json({ error: "Auth unavailable" });
    return null;
  }
}
