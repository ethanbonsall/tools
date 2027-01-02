import { allowRequest, type budgets } from "./rateLimit.mjs";
import type { NextApiRequest, NextApiResponse } from "next";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const access = "__Host-hb-access";

export function isAllowedOrigin(
  origin: string | undefined,
  host: string | undefined,
): boolean {
  if (!origin) return false;
  const configured = process.env.APP_ORIGIN?.split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  if (configured?.length) {
    if (configured.includes(origin)) return true;
    return (
      process.env.NODE_ENV !== "production" && origin === "http://" + host
    );
  }
  return (
    origin === "https://" + host ||
    (process.env.NODE_ENV !== "production" && origin === "http://" + host)
  );
}

export async function requireApiSession(
  req: NextApiRequest,
  res: NextApiResponse,
  group: keyof typeof budgets,
): Promise<{ id: string; email?: string } | null> {
  res.setHeader("Cache-Control", "private, no-store");
  const allowed = isAllowedOrigin(req.headers.origin, req.headers.host);
  if (
    req.method !== "POST" ||
    !allowed ||
    req.headers["x-homebase"] !== "1" ||
    !req.headers["content-type"]?.startsWith("application/json")
  ) {
    res.status(403).end();
    return null;
  }

  if (!(await allowRequest(req, res, group))) return null;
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
    if (!user.id) {
      res.status(401).json({error:"Sign in required"});
      return null;
    }
    if (!(await allowRequest(req, res, group, user.id))) return null;
    return user;
  } catch {
    res.status(503).json({ error: "Auth unavailable" });
    return null;
  }
}
