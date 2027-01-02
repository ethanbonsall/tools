export const liteModel = "gemini-3.5-flash-lite";
export const retiredFlash = "gemini-2.5-flash";
export const defaultModel = () => process.env.GEMINI_MODEL || liteModel;

/** @param {string} _id @param {string} model @param {typeof fetch} send */
export function geminiRequest(_id, model, send = fetch) {
  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) +
    ":generateContent";
  return (/** @type {RequestInit} */ init) => send(url, init);
}
