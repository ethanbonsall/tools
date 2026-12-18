// One request per real click, including keyboard-activated buttons.
let armed;
document.addEventListener(
  "click",
  (event) => {
    if (!event.isTrusted || location.pathname !== "/career") return;
    const button = event.target.closest("button[data-homebase-fill]");
    if (!button) return;
    armed = {
      url: button.dataset.homebaseFill,
      expires: Date.now() + 30000,
    };
  },
  true,
);
window.addEventListener("message", async (event) => {
  if (
    event.source !== window ||
    event.origin !== location.origin ||
    event.data?.type !== "homebase-fill"
  )
    return;
  const { id, payload } = event.data;
  if (!armed || armed.expires < Date.now() || armed.url !== payload?.url)
    return;
  armed = null;
  const reply = (result) =>
    window.postMessage(
      { type: "homebase-result", id, result },
      location.origin,
    );
  try {
    reply(await chrome.runtime.sendMessage(payload));
  } catch {
    reply({ error: "Reload Homebase and reconnect the extension." });
  }
});
document.addEventListener(
  "DOMContentLoaded",
  () => (document.documentElement.dataset.homebaseReview = "1"),
);
