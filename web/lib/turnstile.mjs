const productionHost = "tools.ethanbonsall.com";
const protectedActions = new Set([
  "login",
  "signup",
  "verify",
  "recover",
  "reset_password",
]);

/** @param {unknown} action @param {unknown} token @param {string|undefined} origin */
export async function verifyChallenge(action, token, origin) {
  if (typeof action !== "string" || !protectedActions.has(action)) return true;
  if (typeof token !== "string" || !token.trim() || token.length > 2048)
    return false;
  try {
    const local =
      process.env.NODE_ENV === "development" &&
      !process.env.VERCEL &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin ?? "");
    if (!local && origin !== "https://" + productionHost) return false;
    const secret = local
      ? "1x0000000000000000000000000000000AA"
      : process.env.TURNSTILE_SECRET_KEY?.trim();
    if (!secret) return false;
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret, response: token }),
      },
    );
    if (!response.ok) return false;
    const result = await response.json();
    if (result?.success !== true) return false;
    // Cloudflare's local fixture returns example.com and omits action.
    if (local)
      return result.hostname === "example.com" && result.action === undefined;
    return result.hostname === productionHost && result.action === action;
  } catch {
    return false;
  }
}
