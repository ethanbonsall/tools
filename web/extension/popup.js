import { applicationPage, reviewRows } from "./assist.mjs";
import { protectedPage } from "./review.mjs";
const byId = (id) => document.getElementById(id);
const status = byId("status");
function element(tag, text, parent, cls = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
}
function notify(text, error = false) {
  status.textContent = text;
  status.className = error ? "error" : "";
}
const fail = (e) => notify(e.message || "Reopen Homebase and try again.", true);
async function start() {
  const params = new URLSearchParams(location.search);
  const tab = await chrome.tabs.get(Number(params.get("tab")));
  if (
    !tab?.url?.startsWith("https://") ||
    new URL(tab.url).origin !== params.get("origin") ||
    new URL(tab.url).pathname !== params.get("path") ||
    new URL(tab.url).hostname === "tools.ethanbonsall.com"
  )
    throw Error("Open an application, then click Homebase on the form.");
  const host = new URL(tab.url).hostname;
  byId("site").textContent = host;
  const target = { tabId: tab.id };
  const run = async (request = null) => {
    const [frame] = await chrome.scripting.executeScript({
      target,
      func: applicationPage,
      args: [request],
    });
    if (!frame?.documentId || !frame.result)
      throw Error("The form changed. Reopen Homebase.");
    target.documentIds = [frame.documentId];
    return frame.result;
  };
  const page = await run();
  if (page.url !== tab.url) throw Error("Page changed. Try again.");
  byId("role").textContent = page.role;
  byId("step").textContent = page.heading !== page.role ? page.heading : "";
  // The panel survives multi-step navigation. Only reset edits on a new step.
  let checking = false;
  const timer = setInterval(async () => {
    if (checking || document.hidden) return;
    checking = true;
    try {
      const [next] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => [
          location.href,
          document.querySelector("h1")?.innerText?.trim() || "",
        ],
      });
      if (
        next.documentId !== target.documentIds[0] ||
        next.result[0] !== page.url ||
        next.result[1] !== page.heading
      ) {
        clearInterval(timer);
        location.reload();
      }
    } catch {
      clearInterval(timer);
      document.querySelector("main").hidden = true;
      byId("apply").hidden = true;
      notify("Page access changed. Click Homebase on the application again.");
    } finally {
      checking = false;
    }
  }, 1200);
  const tabs = await chrome.tabs.query({
    url: "https://tools.ethanbonsall.com/career*",
  });
  const source = tabs.find((t) => new URL(t.url).pathname === "/career");
  if (!source)
    throw Error(
      "Open tools.ethanbonsall.com/career in another tab and sign in.",
    );
  const call = async (payload) => {
    const result = await chrome.tabs
      .sendMessage(source.id, { type: "assist", payload }, { frameId: 0 })
      .catch(() => null);
    if (!result) throw Error("Reload Homebase Career and try again.");
    if (result.error) throw Error(result.error);
    return result;
  };
  const bank = await call({});
  const company = page.amazon ? "Amazon" : page.company || host;
  const path = new URL(page.url);
  const jobUrl =
    page.amazon ||
    /^(jobs\.lever\.co|(?:job-)?boards\.greenhouse\.io)$/.test(host)
      ? path.origin + path.pathname
      : "";
  const context = { owner: bank.owner, company, role: page.role, jobUrl };
  const identity = {
    url: page.url,
    title: page.title,
    heading: page.heading,
    role: page.role,
  };
  function verify(current, blocks) {
    if (Object.entries(identity).some(([key, value]) => current[key] !== value))
      throw Error("This step changed. Reopen Homebase.");
    if (protectedPage({ company, url: page.url, blocks }, current.text))
      throw Error("Employer protection stopped autofill.");
  }
  verify(page, bank.blocks);
  async function check() {
    const latest = await call({});
    if (latest.owner !== bank.owner)
      throw Error("Homebase account changed. Reopen the extension.");
    const current = await run();
    verify(current, latest.blocks);
    return current;
  }
  let busy = false;
  function action(button, fn) {
    button.onclick = async () => {
      if (busy) return;
      busy = true;
      button.disabled = true;
      try {
        await fn();
      } catch (e) {
        fail(e);
      } finally {
        busy = false;
        button.disabled = false;
      }
    };
  }
  const tracking = byId("track");
  tracking.hidden = false;
  byId("company").value = company === host ? "" : company;
  byId("title").value = page.role;
  const ask = byId("ask");
  ask.hidden = false;
  if (!page.labels.length) ask.open = true;
  const manualQ = byId("manual-q");
  const manualA = byId("manual-a");
  const manualOut = byId("manual-out");
  action(byId("ask-btn"), async () => {
    const question = manualQ.value.trim();
    if (!question) throw Error("Enter a question first.");
    notify("Drafting answer with Gemini…");
    const response = await call({
      ...context,
      action: "draft",
      questions: [{ id: "manual", question, answer: "" }],
    });
    const draft = response.answers?.[0]?.answer?.trim() || "";
    if (!draft) {
      throw Error(
        "Couldn’t draft an answer for that question. Check if it’s sensitive or try rephrasing.",
      );
    }
    manualA.value = draft;
    manualOut.hidden = false;
    notify("Review the draft answer, copy it, or save it to your bank.");
  });
  byId("manual-copy").onclick = async () => {
    const text = manualA.value.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied answer to clipboard.");
    } catch {
      manualA.select();
      notify("Select and copy the answer above.");
    }
  };
  action(byId("manual-save"), async () => {
    const question = manualQ.value.trim();
    const answer = manualA.value.trim();
    if (!question || !answer) throw Error("Enter both a question and answer.");
    if (/\[(add|insert|provide|enter|your)\b/i.test(answer)) {
      throw Error("Replace the bracketed placeholder before saving.");
    }
    const result = await call({
      ...context,
      action: "save",
      questions: [{ question, answer }],
      version: bank.version,
    });
    if (!result.version) {
      throw Error("Couldn’t save this answer. Refresh Career and try again.");
    }
    bank.version = result.version;
    notify("Saved to your Experience Bank.");
  });
  action(byId("record"), async () => {
    const employer = byId("company").value.trim(),
      title = byId("title").value.trim();
    if (!employer || !title) throw Error("Enter the company and role first.");
    await check();
    const result = await call({
      ...context,
      action: "applied",
      company: employer,
      role: title,
      jobUrl,
    });
    if (!result.recorded) throw Error("Check this record in Homebase.");
    tracking.hidden = true;
    notify(
      result.created
        ? "Added to your pipeline."
        : "Already tracked · " + result.recorded,
    );
  });
  const metrics = byId("summary");
  metrics.hidden = false;
  let reviewed = page.filled || 0;
  function updateCounts(drafts, blank) {
    byId("filled").textContent = String(reviewed);
    byId("drafted").textContent = String(drafts);
    byId("remaining").textContent = String(blank);
  }
  updateCounts(0, page.labels.length);
  async function resume() {
    if (!page.hasResume) return;
    const section = element("section", "", byId("file"));
    const row = element("div", "", section, "row");
    element("strong", "One-page résumé", row);
    const info = element("p", "Preparing PDF…", section);
    const file = await call({ ...context, action: "resume" });
    if (!file.pdf?.startsWith("JVBER"))
      throw Error(
        "No PDF returned. Reload Career and check the extension version.",
      );
    const bytes = Uint8Array.from(atob(file.pdf), (v) => v.charCodeAt(0));
    const link = element("a", "Download PDF", row);
    link.href = URL.createObjectURL(
      new Blob([bytes], { type: "application/pdf" }),
    );
    link.download = file.name;
    info.textContent = file.name;
    element("small", file.source, section);
    const attach = element(
      "button",
      "Attach résumé",
      element("div", "", section),
      "primary",
    );
    action(attach, async () => {
      if (!(await check()).hasResume)
        throw Error("The upload field changed. Check the résumé step.");
      notify("Attaching PDF…");
      const result = await run({
        ...identity,
        file: { name: file.name, pdf: file.pdf },
      });
      attach.hidden = true;
      info.textContent = result.shown
        ? "Filename shown · " + file.name
        : "Check the attachment on the application. Upload could not be confirmed.";
      notify("Review your attachment before continuing.", !result.shown);
    });
  }
  async function questions() {
    if (!page.labels.length) return;
    const fields = page.labels;
    const missing = reviewRows(fields, bank.fields)
      .filter(
        (f) =>
          !f.value &&
          !/\b(race|racial|ethnic\w*|hispanic|latino|gender|veteran|disabilit\w*|pronouns?|linkedin|website|github)\b/i.test(
            f.label,
          ) &&
          !/^(name|first name|last name|full name|email|phone|city|address|zip|postal code|search|url|password)$/i.test(
            f.label.trim(),
          ),
      )
      .map((f) => ({
        id: String(f.index),
        question: f.label,
        choices: f.choices,
        answer: "",
      }));
    let ai = [];
    if (missing.length) {
      notify("Drafting missing answers with Gemini…");
      for (let i = 0; i < missing.length; i += 20) {
        try {
          const response = await call({
            ...context,
            action: "draft",
            questions: missing.slice(i, i + 20),
          });
          ai.push(...(response.answers ?? []));
        } catch {
          // A drafting failure must not hide answers already in the bank.
          break;
        }
      }
    }
    const prepared = reviewRows(fields, bank.fields, ai);
    const rows = prepared
      .sort(
        (a, b) => Number(a.source === "Saved") - Number(b.source === "Saved"),
      )
      .map((f) => {
        const section = element("section", "", byId("questions"));
        section.dataset.source = f.source;
        const label = element("label", f.label, section);
        const input = element(
          f.choices.length ? "select" : "textarea",
          "",
          label,
        );
        if (f.choices.length) {
          input.add(new Option("Leave blank", ""));
          for (const choice of f.choices) input.add(new Option(choice, choice));
        } else
          input.rows = Math.min(7, Math.max(2, Math.ceil(f.value.length / 42)));
        input.value = f.value;
        const row = element("div", "", section, "row");
        element("span", f.source, row);
        const saveLabel = element("label", "", row);
        const save = element("input", "", saveLabel);
        save.type = "checkbox";
        saveLabel.append(" Save to bank");
        return { f, input, save };
      });
    const tally = () =>
      updateCounts(
        rows.filter((r) => r.f.source === "Gemini" && r.input.value.trim())
          .length,
        rows.filter((r) => !r.input.value.trim()).length,
      );
    tally();
    byId("questions").addEventListener("input", tally);
    const apply = byId("apply");
    apply.hidden = false;
    action(apply, async () => {
      const matches = [],
        save = [];
      for (const { f, input, save: checkbox } of rows) {
        const value = input.value.trim();
        if (!value) continue;
        if (/\[(add|insert|provide|enter|your)\b/i.test(value))
          throw Error(
            "Replace the bracketed placeholder or clear that answer.",
          );
        matches.push({ ...f, value });
        if (checkbox.checked) save.push({ question: f.label, answer: value });
      }
      if (!matches.length) throw Error("Enter an answer before filling.");
      const current = await check();
      for (const m of matches)
        if (
          !current.labels.some(
            (f) =>
              f.index === m.index && f.type === m.type && f.label === m.label,
          )
        )
          throw Error("Fields changed. Reopen Homebase to check your answers.");
      if (save.length) {
        const result = await call({
          ...context,
          action: "save",
          questions: save,
          version: bank.version,
        });
        if (!result.version)
          throw Error(
            "Couldn’t save these answers. Refresh Career and try again.",
          );
        bank.version = result.version;
      }
      const result = await run({ ...identity, matches });
      reviewed += result.count;
      updateCounts(0, page.labels.length - result.count);
      if (result.count === matches.length) byId("questions").replaceChildren();
      notify(
        (save.length ? "Saved to bank. " : "") +
          "Filled " +
          result.count +
          " of " +
          matches.length +
          ". Check the form before continuing.",
      );
      apply.hidden = true;
    });
  }
  const results = await Promise.allSettled([resume(), questions()]);
  const failure = results.find((r) => r.status === "rejected");
  if (failure) throw failure.reason;
  notify(
    page.labels.length
      ? "Review answers. Clear any you want to skip."
      : page.hasResume
        ? "Review the PDF before attaching."
        : "No empty supported fields. Check the form before continuing.",
  );
}
byId("refresh").onclick = () => location.reload();
start().catch(fail);
