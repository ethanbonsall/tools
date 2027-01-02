import { authCaptcha, rejectedCaptcha } from "@/lib/turnstile.mjs";
import type { NextApiRequest, NextApiResponse } from "next";
import { serialize } from "cookie";
import { requireApiSession } from "@/lib/serverAuth";
import {
  getUserCredential,
  type PlaidUserCreds,
} from "@/lib/credentialsServer";
import { bankService, resolvePlaidConfig } from "@/lib/plaidServer";

export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };

function clearCookies(res: NextApiResponse) {
  const flags = {
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    maxAge: 0,
  };
  res.setHeader("Set-Cookie", [
    serialize("__Host-hb-access", "", flags),
    serialize("__Host-hb-refresh", "", flags),
    serialize("__Host-hb-window", "", flags),
    serialize("__Host-hb-plaid", "", flags),
  ]);
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res, "deletion");
  if (!user) return;
  const jwt = req.cookies["__Host-hb-access"];
  if (!jwt) return res.status(401).json({ error: "Sign in required" });

  const captcha = authCaptcha(req.body?.["cf-turnstile-response"], req.headers.origin);
  if (!captcha) return res.status(403).json({ error: "Complete the security check and retry." });
  const { password, confirm } = req.body ?? {};
  if (confirm !== "DELETE") {
    return res
      .status(400)
      .json({ error: "Type DELETE to confirm account deletion." });
  }
  if (typeof password !== "string" || !password || password.length > 1024) {
    return res
      .status(400)
      .json({ error: "Enter your current password to confirm." });
  }
  if (!user.email) {
    return res.status(400).json({ error: "Account email unavailable." });
  }

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!base || !apikey) {
    return res.status(503).json({ error: "Service unavailable." });
  }

  try {
    // 1. Re-authenticate password before disconnecting Plaid items.
    const authResp = await fetch(base + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey, "Content-Type": "application/json" },
      body: JSON.stringify({ ...captcha, email: user.email, password }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (await rejectedCaptcha(authResp)) return res.status(403).json({error:"Security check failed. Please try again."});
    if (!authResp.ok) {
      return res
        .status(authResp.status === 429 ? 429 : 400)
        .json({ error: "Password is incorrect." });
    }

    const fresh = await authResp.json();
    if (fresh.user?.id !== user.id || !fresh.access_token || fresh.access_token === jwt) {
      return res.status(403).json({ error: "Password verification failed." });
    }
    try {
      const userCreds = await getUserCredential<PlaidUserCreds>(
        user.id,
        "plaid",
        jwt,
      );
      const plaidConfig = resolvePlaidConfig(user.id, userCreds);
      if (plaidConfig)
        await bankService(plaidConfig, user.id, jwt).disconnectAll();
      // Missing configuration or links in another environment are checked
      // independently by the Edge Function before deleting any files.
    } catch {
      return res
        .status(503)
        .json({
          error:
            "Bank disconnection incomplete. Retry from Settings. If this persists, contact support.",
        });
    }

    const fnResp = await fetch(base + "/functions/v1/delete-account", {
      method: "POST",
      headers: {
        apikey,
        Authorization: "Bearer " + jwt,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ verification: fresh.access_token, confirm: "DELETE" }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(50000),
    });
    if (!fnResp.ok) {
      const errBody = (await fnResp.json().catch(() => ({}))) as {
        error?: string;
      };
      return res
        .status(
          fnResp.status >= 400 && fnResp.status < 600 ? fnResp.status : 502,
        )
        .json({
          error: errBody.error || "Could not delete account. Please try again.",
        });
    }

    const result = await fnResp.json();
    if (
      result?.deleted !== true ||
      result.storageCleaned !== true ||
      result.plaidCleaned !== true
    )
      return res
        .status(502)
        .json({ error: "Account deletion could not be confirmed." });
    clearCookies(res);
    return res.status(200).json({ deleted: true });
  } catch {
    return res.status(503).json({ error: "Service unavailable." });
  }
}
