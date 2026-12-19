// The host page only gets a launcher. Bank data stays inside the extension.
(() => {
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    :host{all:initial!important;position:fixed!important;top:36%!important;right:0!important;z-index:2147483646!important}
    button{display:flex;align-items:center;gap:8px;border:1px solid #ffffff30;padding:11px 12px;
      background:#20232b;color:white;border-radius:13px 0 0 13px;box-shadow:0 4px 20px #10132230;
      font:600 13px system-ui;cursor:pointer;transition:background .15s}
    button:hover,button:focus-visible{background:#35394a}
    button:focus-visible{outline:3px solid #809aff}
    span{display:grid;grid-template-columns:repeat(2,8px);gap:2px}
    i{border-radius:2px;background:#a4b6ff;height:8px}
    i:last-child{background:#fff}
    b{font-weight:inherit;overflow:hidden;max-width:0;transition:max-width .18s}
    button:hover b,button:focus-visible b{max-width:85px}
    @media(prefers-reduced-motion:reduce){b{transition:none}}
  `;
  const button = document.createElement("button");
  button.type = "button";
  button.title = "Open Homebase";
  button.setAttribute("aria-label", "Open Homebase application sidebar");
  const mark = document.createElement("span");
  for (let i = 0; i < 4; i++) mark.append(document.createElement("i"));
  const label = document.createElement("b");
  label.textContent = "Homebase";
  button.append(mark, label);
  root.append(style, button);
  button.addEventListener("click", async (event) => {
    if (!event.isTrusted) return;
    try {
      if (await chrome.runtime.sendMessage({ type: "open-panel" })) return;
    } catch {
      /* Extension may have been reloaded. */
    }
    label.textContent = "Reload tab";
  });
  chrome.runtime.sendMessage({ type: "prepare-panel" }).catch(() => {});
  document.documentElement.append(host);
})();
