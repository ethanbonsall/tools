import type { NextApiRequest, NextApiResponse } from "next";
import { serialize } from "cookie";
import { requireApiSession } from "@/lib/serverAuth";
import {
  getUserCredential,
  type PlaidUserCreds,
} from "@/lib/credentialsServer";
import { bankService, resolvePlaidConfig } from "@/lib/plaidServer";

export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };
const cookieName = "__Host-hb-plaid";
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res, "plaid");
  if (!user) return;
  const { action, owner, id, publicToken } = req.body ?? {};
  const expires = Number(req.cookies["__Host-hb-window"]);
  if (
    owner !== user.id ||
    !Number.isSafeInteger(expires) ||
    expires <= Date.now() / 1000
  )
    return res.status(403).end();
  const jwt = req.cookies["__Host-hb-access"]!;
  const userCreds = await getUserCredential<PlaidUserCreds>(
    user.id,
    "plaid",
    jwt,
  );
  const config = resolvePlaidConfig(user.id, userCreds);
  if (!config)
    return action === "snapshot"
      ? res.json({ mode: "disabled", source: "none", banks: [] })
      : res.status(403).end();
  if (config.redirect && new URL(config.redirect).origin !== req.headers.origin)
    return res.status(403).end();
  const service = bankService(config, user.id, jwt);
  const cookie = req.cookies[cookieName] || "";
  function setLink(value = "") {
    res.setHeader(
      "Set-Cookie",
      serialize(cookieName, value, {
        secure: true,
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: value ? 1800 : 0,
      }),
    );
  }
  try {
    switch (action) {
      case "snapshot":
        return res.json({ ...(await service.snapshot()), source: config.source });
      case "start": {
        const result = await service.start(id);
        setLink(result.cookie);
        return res.json({ token: result.token });
      }
      case "resume":
        return res.json({ token: service.resume(cookie).token });
      case "finish":
        await service.finish(cookie, publicToken);
        setLink();
        return res.json({ ok: true });
      case "disconnect":
        await service.disconnect(id);
        return res.json({ ok: true });
      default:
        return res.status(400).end();
    }
  } catch (error) {
    const duplicate = error instanceof Error && error.message === "DUPLICATE";
    return res
      .status(duplicate ? 409 : 502)
      .json({
        error: duplicate
          ? "That institution is already connected."
          : "Couldn’t complete this bank request. Please try again.",
      });
  }
}
