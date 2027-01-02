import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// [requests per client IP, requests per verified user or credential] per minute.
// Stable groups prevent changing a URL or operation name to reset a counter.
export const budgets = {
  auth: [20, 6],
  recovery: [8, 3],
  password: [12, 5],
  logout: [60, 0],
  session: [300, 150],
  data: [600, 300],
  food: [120, 0],
  ai: [40, 15],
  widget: [300, 120],
  answers: [100, 40],
  resumeRead: [150, 60],
  resumeGenerate: [40, 15],
  coverLetter: [40, 15],
  applied: [150, 60],
  discovery: [8, 2],
  daily: [40, 3],
  mail: [90, 20],
  documents: [60, 20],
  integrations: [30, 10],
  plaid: [60, 20],
  export: [8, 2],
  deletion: [6, 3],
};
/** @param {unknown} action @returns {keyof typeof budgets} */
export function widgetGroup(action) {
  switch (action) {
    case "resume": return "resumeRead";
    case "cover-letter": return "coverLetter";
    case "applied": return "applied";
    default: return "widget";
  }
}

const availableDuringOutage = new Set(["food", "session", "data", "logout"]);
const localSalt = randomBytes(32);

/** @param {import("next").NextApiRequest} req */
function client(req) {
  const forwarded = req.headers["x-vercel-forwarded-for"];
  if (
    process.env.VERCEL === "1" &&
    typeof forwarded === "string" &&
    isIP(forwarded)
  )
    return forwarded;
  return req.socket?.remoteAddress || "unknown";
}

function distributed() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url && !token) return null;
  if (!url || !token) throw Error("Incomplete Redis configuration");
  const redis = new Redis({ url, token, retry: false, enableTelemetry: false });
  const instances = new Map();
  return async (/** @type {string} */ key, /** @type {number} */ count) => {
    let limiter = instances.get(count);
    if (!limiter) {
      limiter = new Ratelimit({
        redis,
        limiter: Ratelimit.fixedWindow(count, "1 m"),
        prefix: "hb:rl:v1",
        analytics: false,
        ephemeralCache: false,
        timeout: 1500,
      });
      instances.set(count, limiter);
    }
    const result = await limiter.limit(key);
    if (result.reason === "timeout") throw Error("Limiter unavailable");
    return result;
  };
}

/** @typedef {keyof typeof budgets} Group */
/** @typedef {(key:string, count:number)=>Promise<{success:boolean,reset:number}>} Counter */
/** @param {()=>Counter|null} [connect] */
export function makeGuard(connect = distributed) {
  const local = new Map();
  let windowId = -1;
  /** @type {Counter|null|undefined} */
  let counter;
  /**
   * @param {import("next").NextApiRequest} req
   * @param {import("next").NextApiResponse} res
   * @param {Group} group
   * @param {string} [subject] Omit for the pre-authentication IP check.
   */
  return async function guard(req, res, group, subject) {
    const scope = subject === undefined ? "ip" : "subject";
    const count = budgets[group][scope === "ip" ? 0 : 1];
    const hash = createHmac(
      "sha256",
      process.env.UPSTASH_REDIS_REST_TOKEN || localSalt,
    )
      .update(subject ?? client(req))
      .digest("hex");
    const key = [process.env.VERCEL_ENV || "local", group, scope, hash].join(
      ":",
    );
    const now = Date.now();
    let result;
    try {
      if (counter === undefined) counter = connect();
      if (counter) result = await counter(key, count);
    } catch {
      if (!availableDuringOutage.has(group)) {
        res.setHeader("Retry-After", "10");
        res
          .status(503)
          .json({ error: "Temporarily unavailable. Try again shortly." });
        return false;
      }
    }
    if (!result) {
      // Local development or degraded low-risk reads. Never hold raw identifiers.
      const minute = Math.floor(now / 60000);
      if (windowId !== minute) {
        local.clear();
        windowId = minute;
      }
      const bucket =
        local.size >= 10000 && !local.has(key) ? "overflow:" + group : key;
      const used = (local.get(bucket) ?? 0) + 1;
      local.set(bucket, used);
      result = { success: used <= count, reset: (minute + 1) * 60000 };
    }
    if (result.success) return true;
    res.setHeader(
      "Retry-After",
      String(Math.max(1, Math.ceil((result.reset - now) / 1000))),
    );
    res
      .status(429)
      .json({ error: "Too many requests. Please wait and try again." });
    return false;
  };
}

export const allowRequest = makeGuard();
