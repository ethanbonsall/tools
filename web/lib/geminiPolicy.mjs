// Server-only. Opt in with one verified Supabase UUID, never a request body ID.
export const liteModel = "gemini-3.5-flash-lite";
export const retiredFlash = "gemini-2.5-flash";
export const priorityModel = "gemini-3.8-flash";
export const defaultModel = () => process.env.GEMINI_MODEL || liteModel;

/** @param {string} id */
export function priorityOwner(id) {
  const selected = process.env.GEMINI_PRIORITY_USER_ID?.trim();
  return (
    !!selected &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(selected) &&
    id === selected &&
    !!process.env.GEMINI_ALLOWED_USER_IDS?.split(",").some(
      (entry) => entry.trim() === id,
    )
  );
}

/** @param {string} id @param {string} model @param {typeof fetch} send */
export function geminiRequest(id, model, send = fetch) {
  const priority = priorityOwner(id);
  const url = (/** @type {string} */ name) =>
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(name) +
    ":generateContent";
  return async (/** @type {RequestInit} */ init) => {
    if (!priority) return send(url(model), init);
    // Both attempts share the same credential, request body and deadline.
    const options = { ...init, redirect: /** @type {const} */ ("error") };
    const first = await send(url(priorityModel), options);
    if (first.status !== 429) return first;
    await first.body?.cancel().catch(() => {});
    return send(url(liteModel), options);
  };
}
