import {priorityModel,priorityOwner} from "@/lib/geminiPolicy.mjs";
import type { NextApiRequest, NextApiResponse } from "next";
import { requireApiSession } from "@/lib/serverAuth";
import {
  credentialsKey,
  deleteUserCredential,
  getUserCredential,
  maskSecret,
  saveUserCredential,
  validateGeminiCreds,
  validatePlaidCreds,
  type GeminiUserCreds,
  type IntegrationStatus,
  type PlaidUserCreds,
} from "@/lib/credentialsServer";
import { settings as serverPlaidSettings } from "@/lib/plaidServer";
import { resumeKey as serverResumeKey, resumeMode as serverResumeMode } from "@/lib/resumeAi";

export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };

function isAllowedOwner(owner: string): boolean {
  const allowed = process.env.GEMINI_ALLOWED_USER_IDS?.split(",").map((v) =>
    v.trim(),
  );
  return Boolean(owner && allowed?.includes(owner));
}

async function buildStatus(owner: string, jwt: string): Promise<IntegrationStatus> {
  const isOwner = isAllowedOwner(owner);
  const key = credentialsKey();
  const [userPlaid, userGemini] = await Promise.all([
    isOwner
      ? null
      : getUserCredential<PlaidUserCreds>(owner, "plaid", jwt, key ?? undefined),
    isOwner
      ? null
      : getUserCredential<GeminiUserCreds>(owner, "gemini", jwt, key ?? undefined),
  ]);

  const srvPlaid = serverPlaidSettings(owner);
  const srvGeminiKey = serverResumeKey(owner);
  const srvGeminiMode = serverResumeMode(owner);

  return {
    isOwner,
    encryptionReady: Boolean(key),
    plaid: userPlaid
      ? {
          configured: true,
          source: "user",
          mode: userPlaid.mode,
          hint: maskSecret(userPlaid.secret),
          clientIdHint: maskSecret(userPlaid.client_id),
          redirect: userPlaid.redirect ?? null,
        }
      : srvPlaid
        ? {
            configured: true,
            source: "server",
            mode: srvPlaid.mode,
            hint: null,
            clientIdHint: null,
            redirect: srvPlaid.redirect ?? null,
          }
        : {
            configured: false,
            source: "none",
            mode: "disabled",
            hint: null,
            clientIdHint: null,
            redirect: null,
          },
    gemini: userGemini
      ? {
          configured: true,
          source: "user",
          mode: userGemini.mode,
          hint: maskSecret(userGemini.api_key),
          model: userGemini.model ?? null,
        }
      : srvGeminiKey
        ? {
            configured: true,
            source: "server",
            mode: srvGeminiMode,
            hint: null,
            model: priorityOwner(owner)?priorityModel:process.env.GEMINI_MODEL || null,
          }
        : {
            configured: false,
            source: "none",
            mode: "off",
            hint: null,
            model: null,
          },
  };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res, "integrations");
  if (!user) return;
  const jwt = req.cookies["__Host-hb-access"];
  if (!jwt) return res.status(401).json({ error: "Sign in required" });

  const { action, provider, owner } = req.body ?? {};
  if (owner !== undefined && owner !== user.id) {
    return res.status(403).end();
  }

  try {
    if (action === "status") {
      return res.json(await buildStatus(user.id, jwt));
    }

    if (provider !== "plaid" && provider !== "gemini") {
      return res.status(400).json({ error: "Unknown provider." });
    }

    if (isAllowedOwner(user.id)) {
      return res.status(403).json({
        error: "Server-managed credentials are enabled for this account.",
      });
    }

    if (action === "delete") {
      await deleteUserCredential(user.id, provider, jwt);
      return res.json(await buildStatus(user.id, jwt));
    }

    if (action === "save") {
      if (!credentialsKey()) {
        return res.status(503).json({
          error:
            "Server encryption key is not configured. Ask the host to set CREDENTIALS_KEY or PLAID_TOKEN_KEY.",
        });
      }
      if (provider === "plaid") {
        const creds = validatePlaidCreds(req.body);
        if (!creds) {
          return res.status(400).json({
            error:
              "Enter a valid production Plaid client ID, secret, and optional HTTPS /finances redirect URI.",
          });
        }
        await saveUserCredential(user.id, "plaid", creds, jwt);
      } else {
        const creds = validateGeminiCreds(req.body);
        if (!creds) {
          return res.status(400).json({
            error:
              "Enter a valid Gemini API key (16–256 characters, no spaces) and optional valid model name.",
          });
        }
        await saveUserCredential(user.id, "gemini", creds, jwt);
      }
      return res.json(await buildStatus(user.id, jwt));
    }

    return res.status(400).json({ error: "Invalid action." });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "MIGRATION_REQUIRED") {
      return res.status(503).json({
        error:
          "The user_credentials database table has not been migrated yet.",
      });
    }
    if (code === "NO_KEY") {
      return res.status(503).json({
        error:
          "Server encryption key is not configured. Set CREDENTIALS_KEY or PLAID_TOKEN_KEY.",
      });
    }
    return res.status(502).json({
      error: "Couldn’t update integration settings. Please try again.",
    });
  }
}
