import { rejectedCaptcha, authCaptcha, verifyChallenge } from "../../lib/turnstile.mjs";
import { allowRequest } from "../../lib/rateLimit.mjs";
import type { NextApiRequest, NextApiResponse } from "next";
import { serialize } from "cookie";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const access = "__Host-hb-access";
const refresh = "__Host-hb-refresh";
const windowCookie = "__Host-hb-window";
const lifetime = 21 * 86400;
const tables = new Set([
  "career_swelist", "career_discovery", "career_shortlists", "career_daily_resumes", "career_mail_links", "career_mail_events", "rpc/review_career_mail", "rpc/refresh_career_queue",
  "users", "todos", "goals", "goal_progress", "workspace_entries", "accounts", "finance_profiles", "finance_plans", "transactions", "recurring_rules",
  "health_profiles", "health_daily_logs", "health_meals", "health_meal_items",
  "health_exercises", "health_weight_goals", "health_events", "career_profiles", "career_applications", "suggestions", "rpc/move_todos",
]);

function cookies(res: NextApiResponse, token = "", rotation = "", seconds = 0, remaining = lifetime) {
  const flags = { path: "/", httpOnly: true, secure: true, sameSite: "lax" as const };
  res.setHeader("Set-Cookie", [
    serialize(access, token, { ...flags, maxAge: Math.min(900, seconds) }),
    ...(!rotation ? [serialize("__Host-hb-plaid", "", { ...flags, maxAge: 0 })] : []),
    serialize(refresh, rotation, { ...flags, maxAge: rotation ? remaining : 0 }),
    ...(remaining === lifetime || !rotation ? [serialize(windowCookie,
      rotation ? String(Math.floor(Date.now()/1000) + lifetime) : "",
      { ...flags, maxAge: rotation ? lifetime : 0 })] : []),
  ]);
}

function auth(path: string, body?: object, token?: string, method?: string) {
  return fetch(url + "/auth/v1/" + path, {
    method: method ?? (body ? "POST" : "GET"),
    headers: { apikey, "Content-Type": "application/json",
      ...(token && { Authorization: "Bearer " + token }) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  const origin = req.headers.origin;
  const configuredOrigins = process.env.APP_ORIGIN?.split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const allowed = Boolean(
    origin &&
      (configuredOrigins?.length
        ? configuredOrigins.includes(origin) ||
          (process.env.NODE_ENV !== "production" &&
            origin === "http://" + req.headers.host)
        : origin === "https://" + req.headers.host ||
          (process.env.NODE_ENV !== "production" &&
            origin === "http://" + req.headers.host)),
  );
  if (req.method !== "POST" || !allowed || req.headers["x-homebase"] !== "1" || !req.headers["content-type"]?.startsWith("application/json")) {
    return res.status(403).end();
  }
  const {
    action, email, password, username, code,
    currentPassword, newPassword, accessToken, refreshToken, expiresIn, tokenHash,
  } = req.body ?? {};
  const group = ["login", "signup", "verify"].includes(action) ? "auth"
    : ["recover", "reset_password"].includes(action) ? "recovery"
    : action === "change_password" ? "password"
    : action === "data" ? "data" : "session";
  if (action === "logout") cookies(res);
  if (!(await allowRequest(req, res, action === "logout" ? "logout" : group))) return;
  if ((group === "auth" || (action === "recover" && email)) &&
      typeof email === "string" && email.length <= 320 &&
      !(await allowRequest(req, res, group, email.trim().toLowerCase()))) return;
  const captcha = authCaptcha(req.body?.["cf-turnstile-response"], origin);
  if (["login", "signup", "recover", "change_password"].includes(action) && !captcha)
    return res.status(403).json({ error: "Complete the security check and retry." });
  if (!(await verifyChallenge(action, req.body?.["cf-turnstile-response"], origin))) {
    return res.status(403).json({ error: "Security check failed. Please try again." });
  }
  let token = req.cookies[access];
  const rotation = req.cookies[refresh];
  const expired = () => {
    cookies(res);
    return res.status(401).json({ user: null });
  };
  try {
    if (["login", "signup", "verify"].includes(action)) {
      if (typeof email !== "string" || email.length > 320 ||
          (action === "verify" ? typeof code !== "string" :
            typeof password !== "string" || password.length > 1024 ||
            (action === "signup" && password.length < 10))) return res.status(400).end();
      const result = action === "verify"
        ? await auth("verify", { email, token: code, type: "email" })
        : action === "signup"
          ? await auth("signup", { ...captcha, email, password, data: { username: String(username ?? "").slice(0,100) } })
          : await auth("token?grant_type=password", { ...captcha, email, password });
      if (await rejectedCaptcha(result)) return res.status(403).json({error:"Security check failed. Please try again."});
      if (!result.ok) return res.status(result.status === 429 ? 429 : 400).json({ error: true });
      const session = await result.json();
      if (!session.access_token) return res.json({ confirmation: true });
      cookies(res, session.access_token, session.refresh_token, session.expires_in);
      return res.json({ user: { id: session.user.id, email: session.user.email } });
    }
    if (action === "recover" && typeof email === "string" && email.trim()) {
      if (email.length > 320) return res.status(400).end();
      const redirectTo = `${origin}/reset-password`;
      const result = await auth(
        `recover?redirect_to=${encodeURIComponent(redirectTo)}`,
        { ...captcha, email: email.trim() },
      );
      if (await rejectedCaptcha(result)) return res.status(403).json({error:"Security check failed. Please try again."});
      if (!result.ok) return res.status(result.status === 429 ? 429 : 400).json({ error: true });
      return res.json({ sent: true });
    }
    if (action === "reset_password") {
      const proof = tokenHash || accessToken;
      if (typeof proof === "string" && proof && !(await allowRequest(req, res, group, proof))) return;
      if (typeof password !== "string" || password.length < 10 || password.length > 1024) {
        return res.status(400).json({ error: "Choose a password with at least 10 characters." });
      }
      let activeAccess = typeof accessToken === "string" && accessToken ? accessToken : "";
      let activeRefresh = typeof refreshToken === "string" && refreshToken ? refreshToken : "";
      let activeExpires = Number(expiresIn) || 3600;
      if (!activeAccess) {
        const hasHash = typeof tokenHash === "string" && tokenHash.length > 0 && tokenHash.length <= 512;
        const hasOtp = typeof email === "string" && email.length <= 320 && typeof code === "string" && code.length > 0 && code.length <= 128;
        if (!hasHash && !hasOtp) return res.status(400).json({ error: "Missing or invalid reset credentials." });
        const verifyRes = await auth(
          "verify",
          hasHash
            ? { token_hash: tokenHash, type: "recovery" }
            : { email: email.trim(), token: code.trim(), type: "recovery" },
        );
        if (!verifyRes.ok) {
          return res.status(verifyRes.status === 429 ? 429 : 400).json({ error: "Reset link or code is invalid or expired." });
        }
        const verified = await verifyRes.json();
        activeAccess = verified.access_token;
        activeRefresh = verified.refresh_token ?? "";
        activeExpires = Number(verified.expires_in) || 3600;
      }
      if (!activeAccess) return res.status(400).json({ error: "Reset link or code is invalid or expired." });
      const updateRes = await auth("user", { password }, activeAccess, "PUT");
      if (!updateRes.ok) {
        return res.status(updateRes.status === 429 ? 429 : 400).json({ error: "Could not update password. Request a new reset link." });
      }
      const updatedUser = await updateRes.json();
      if (activeRefresh) cookies(res, activeAccess, activeRefresh, activeExpires);
      return res.json({
        user: {
          id: updatedUser.id,
          email: updatedUser.email,
          username: typeof updatedUser.user_metadata?.username === "string" ? updatedUser.user_metadata.username : null,
        },
      });
    }
    if (!rotation) return expired();
    const remaining = Math.min(lifetime, Number(req.cookies[windowCookie] ?? 0) - Math.floor(Date.now()/1000));
    const ended = !Number.isSafeInteger(remaining) || remaining <= 0;
    let identity = token ? await auth("user", undefined, token) : null;
    if (!identity || [401,403].includes(identity.status)) {
      const result = await auth("token?grant_type=refresh_token", { refresh_token: rotation });
      if (!result.ok) {
        if ([400,401,403].includes(result.status)) return expired();
        return res.status(503).end();
      }
      const session = await result.json();
      token = session.access_token as string;
      if (action !== "logout" && !ended) cookies(res, token, session.refresh_token, session.expires_in, remaining);
      identity = await auth("user", undefined, token);
    }
    if (!identity.ok) return [401,403].includes(identity.status) ? expired() : res.status(503).end();
    const user = await identity.json();
    if (action === "logout" || ended) {
      cookies(res);
      const result = await auth("logout?scope=local", {}, token);
      if (ended) return expired();
      return res.status(result.ok ? 204 : 503).end();
    }
    if (!(await allowRequest(req, res, group, user.id))) return;
    if (action === "session") return res.json({ user: { id: user.id, email: user.email,
      username: typeof user.user_metadata?.username === "string" ? user.user_metadata.username : null } });
    if (action === "recover") {
      if (typeof user.email !== "string" || !user.email) return res.status(400).end();
      const redirectTo = `${origin}/reset-password`;
      const result = await auth(
        `recover?redirect_to=${encodeURIComponent(redirectTo)}`,
        { email: user.email },
      );
      if (!result.ok) return res.status(result.status === 429 ? 429 : 400).json({ error: true });
      return res.json({ sent: true });
    }
    if (action === "update_profile") {
      if (username !== null && typeof username !== "string") return res.status(400).end();
      const clean = typeof username === "string" ? username.trim().slice(0, 100) : "";
      const result = await auth("user", { data: { username: clean || null } }, token, "PUT");
      if (!result.ok) return res.status(400).json({ error: true });
      return res.json({ user: { id: user.id, email: user.email, username: clean || null } });
    }
    if (action === "change_password") {
      if (typeof currentPassword !== "string" || !currentPassword || currentPassword.length > 1024 ||
          typeof newPassword !== "string" || newPassword.length < 10 || newPassword.length > 1024) {
        return res.status(400).json({ error: "Enter your current password and a new password of at least 10 characters." });
      }
      const checkRes = await auth("token?grant_type=password", { ...captcha, email: user.email, password: currentPassword });
      if (await rejectedCaptcha(checkRes)) return res.status(403).json({error:"Security check failed. Please try again."});
      if (!checkRes.ok) {
        return res.status(checkRes.status === 429 ? 429 : 400).json({ error: "Current password is incorrect." });
      }
      const verified = await checkRes.json();
      const freshAccess = verified.access_token || token;
      const updateRes = await auth("user", { password: newPassword }, freshAccess, "PUT");
      if (!updateRes.ok) {
        return res.status(updateRes.status === 429 ? 429 : 400).json({ error: "Couldn’t update password." });
      }
      if (verified.access_token && verified.refresh_token) {
        cookies(res, verified.access_token, verified.refresh_token, verified.expires_in, remaining);
      }
      return res.json({ ok: true });
    }
    const { table, query, method, body, owner, prefer, single } = req.body;
    if (action !== "data" || !tables.has(table) || typeof query !== "string" || query.length > 2048 ||
        !["GET","POST","PATCH","DELETE"].includes(method) || owner !== user.id) {
      return res.status(403).end();
    }
    // Use only the current user's JWT and the public key. Postgres enforces RLS.
    const target = new URL(url + "/rest/v1/" + table);
    target.search = query;
    const result = await fetch(target, {
      method,
      headers: { apikey, Authorization: "Bearer " + token, "Content-Type": "application/json",
        Accept: single ? "application/vnd.pgrst.object+json" : "application/json",
        Prefer: typeof prefer === "string" ? prefer : "" },
      body: method === "GET" ? undefined : body,
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    res.setHeader("Content-Type", "application/json");
    const range = result.headers.get("content-range");
    if (range) res.setHeader("Content-Range", range);
    return res.status(result.status).end(await result.text());
  } catch {
    return res.status(503).json({ error: "Service unavailable" });
  }
}
