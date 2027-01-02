import { allowRequest } from "@/lib/rateLimit.mjs";
import type { NextApiRequest, NextApiResponse } from "next";
import { brandedMatches, productsById } from "@/lib/brandedFoods";
import { isAllowedOrigin } from "@/lib/serverAuth";

export const config = { api: { bodyParser: { sizeLimit: "8kb" } } };

// Public USDA data only. Keep typed searches out of URLs and HTTP caches.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (
    req.method !== "POST" ||
    !isAllowedOrigin(req.headers.origin, req.headers.host) ||
    req.headers["x-homebase"] !== "1"
  )
    return res.status(403).end();
  if (!(await allowRequest(req, res, "food"))) return;
  const { query, ids } = req.body ?? {};
  if (typeof query === "string" && query.length <= 90)
    return res.json(brandedMatches(query));
  if (
    Array.isArray(ids) &&
    ids.length <= 100 &&
    ids.every(Number.isSafeInteger)
  )
    return res.json(productsById(ids));
  return res.status(400).end();
}
