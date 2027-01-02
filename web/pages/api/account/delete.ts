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
      .json({ error: 'Type DELETE to confirm account deletion.' });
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
    // 1. Re-authenticate with password before performing destructive deletion.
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

    // 2. Best-effort disconnect of any linked Plaid items.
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
      // Continue account deletion even if an external Plaid item fails to revoke.
    }

    // 3. Best-effort delete private Storage transcript object.
    await fetch(
      new URL(
        `/storage/v1/object/career-documents/${user.id}/transcript.pdf`,
        base,
      ),
      {
        method: "DELETE",
        headers: { apikey, Authorization: "Bearer " + jwt },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      },
    ).catch(() => {});

    // 4. Delete auth.users row (cascades across all public.* and career_private.* tables).
    const rpcResp = await fetch(base + "/rest/v1/rpc/delete_my_account", {
      method: "POST",
      headers: {
        apikey,
        Authorization: "Bearer " + jwt,
        "Content-Type": "application/json",
      },
      body: "{}",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!rpcResp.ok) {
      const text = await rpcResp.text().catch(() => "");
      if (/PGRST202|42883|does not exist/i.test(text)) {
        return res.status(503).json({
          error:
            "Account deletion has not been enabled on the database yet. Apply the latest migration.",
        });
      }
      return res
        .status(502)
        .json({ error: "Could not delete account. Please try again." });
    }

    clearCookies(res);
    return res.status(200).json({ deleted: true });
  } catch {
    return res.status(503).json({ error: "Service unavailable." });
  }
}
