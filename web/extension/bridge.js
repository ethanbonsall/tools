// Each selected destination gets one use per trusted click.
(() => {
  if (globalThis.homebaseBridgeInstalled) return;
  globalThis.homebaseBridgeInstalled = true;
  let armed;
  document.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || location.pathname !== "/career") return;
      const link = event.target.closest("a[data-homebase-listing]");
      if (
        link?.dataset.homebaseListing &&
        !event.defaultPrevented &&
        /^https:\/\//.test(link.href)
      ) {
        // A Chrome reload invalidates scripts in already open Homebase tabs.
        // Keep native navigation until the worker actually accepts a message.
        let pending;
        try {
          const listing = JSON.parse(link.dataset.homebaseListing);
          pending = chrome.runtime.sendMessage({
            type: "open-listing",
            listing: { ...listing, url: link.href },
            background: event.metaKey || event.ctrlKey,
          });
        } catch {
          return;
        }
        event.preventDefault();
        pending.then(
          (ok) => {
            if (!ok) window.open(link.href, "_blank", "noopener,noreferrer");
          },
          () => window.open(link.href, "_blank", "noopener,noreferrer"),
        );
        return;
      }
      const button = event.target.closest(
        "button[data-homebase-fill],button[data-homebase-batch]",
      );
      if (!button || !chrome.runtime?.id) return;
      armed = null;
      const urls = button.dataset.homebaseBatch
        ? JSON.parse(button.dataset.homebaseBatch)
        : [button.dataset.homebaseFill];
      if (!Array.isArray(urls) || !urls.length || urls.length > 10) return;
      armed = {
        urls: new Set(urls),
        expires: Date.now() + 60000,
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
    if (
      !armed ||
      armed.expires < Date.now() ||
      !armed.urls.delete(payload?.url)
    )
      return;
    if (!armed.urls.size) armed = null;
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
  const mark = () => (document.documentElement.dataset.homebaseReview = "2");
  if (document.documentElement && document.readyState !== "loading") mark();
  else document.addEventListener("DOMContentLoaded", mark);

  if (chrome.runtime.onMessage)
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      if (sender.id !== chrome.runtime.id || location.pathname !== "/career")
        return;
      if (!["transcript", "assist"].includes(msg.type)) return;
      const transcript = msg.type === "transcript";
      const post = () =>
        fetch("/api/career/" + (transcript ? "transcript" : "assist"), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: { "Content-Type": "application/json", "x-homebase": "1" },
          body: JSON.stringify(
            transcript
              ? { action: "download", owner: msg.owner }
              : (msg.payload ?? {}),
          ),
        });
      post()
        .then(async (res) => {
          if (res.status !== 401) return res;
          const renewed = await fetch("/api/session", {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: { "Content-Type": "application/json", "x-homebase": "1" },
            body: JSON.stringify({ action: "session" }),
          });
          return renewed.ok ? post() : res;
        })
        .then(async (res) => {
          if (transcript && res.status === 404) return { missing: true };
          if (!res.ok) {
            if (transcript) return null;
            if (res.status === 409)
              return {
                error:
                  msg.payload?.action === "applied"
                    ? "Check your pipeline for an existing or changed application."
                    : "Experience Bank changed. Reopen Homebase to refresh your answers.",
              };
            return {
              error:
                res.status === 401
                  ? "Sign in to Homebase Career again."
                  : "Homebase couldn’t complete this step. Check your profile and retry.",
            };
          }
          const result = await res.json();
          if (!transcript && msg.payload?.action === "save" && result.version)
            window.dispatchEvent(new Event("homebase-bank-saved"));
          if (
            !transcript &&
            msg.payload?.action === "applied" &&
            result.recorded
          )
            window.dispatchEvent(new Event("homebase-application-recorded"));
          return result;
        })
        .then(reply, () => reply(null));
      return true;
    });
})();
