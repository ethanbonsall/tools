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
  const user = await requireApiSession(req, res);
  if (!user) return;
  const jwt = req.cookies["__Host-hb-access"];
  if (!jwt) return res.status(401).json({ error: "Sign in required" });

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
      body: JSON.stringify({ email: user.email, password }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!authResp.ok) {
      return res
        .status(authResp.status === 429 ? 429 : 400)
        .json({ error: "Password is incorrect." });
    }

    // 2. Best-effort disconnect of any linked Plaid items (encryption keys live here, not in Edge Functions).
    try {
      const userCreds = await getUserCredential<PlaidUserCreds>(
        user.id,
        "plaid",
        jwt,
      );
      const plaidConfig = resolvePlaidConfig(user.id, userCreds);
      if (plaidConfig) {
        const service = bankService(plaidConfig, user.id, jwt);
        const snap = await service.snapshot();
        await Promise.allSettled(
          snap.banks.map((bank) => service.disconnect(bank.id)),
        );
      }
    } catch {
      // Continue deletion even if an external Plaid item fails to revoke.
    }

    // 3. Call the delete-account Edge Function (verifies JWT + password again,
    // deletes auth.users via service_role cascading all DB rows, and cleans up Storage).
    const fnResp = await fetch(base + "/functions/v1/delete-account", {
      method: "POST",
      headers: {
        apikey,
        Authorization: "Bearer " + jwt,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password, confirm: "DELETE" }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!fnResp.ok) {
      const errBody = (await fnResp.json().catch(() => ({}))) as {
        error?: string;
      };
      return res
        .status(fnResp.status >= 400 && fnResp.status < 600 ? fnResp.status : 502)
        .json({
          error:
            errBody.error || "Could not delete account. Please try again.",
        });
    }

    clearCookies(res);
    return res.status(200).json({ deleted: true });
  } catch {
    return res.status(503).json({ error: "Service unavailable." });
  }
}
