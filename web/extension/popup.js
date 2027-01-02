import { sameListing } from "./listing.mjs";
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
  let checking = false,
    busy = false,
    pendingStructure;
  const timer = setInterval(async () => {
    if (checking || busy || document.hidden) return;
    checking = true;
    try {
      const [next] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: applicationPage,
        args: ["watch"],
      });
      const structure = next.result[2];
      // Two identical reads keep transient menus and loading skeletons
      // from resetting a review during a single-page navigation.
      const changed = structure && structure !== page.structure;
      const stableChange = changed && structure === pendingStructure;
      pendingStructure = changed ? structure : undefined;
      if (
        stableChange ||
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
      byId("saved-only").hidden = true;
      notify("Page access changed. Click Homebase on the application again.");
    } finally {
      checking = false;
    }
  }, 700);
  if (page.login && !page.labels.length) {
    notify(
      "Sign in on the employer’s site. Homebase will check the next section automatically. If the site changes domains, click Homebase again.",
    );
    return;
  }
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
  const key = "listing:" + tab.id;
  const parentKey = "listing:" + tab.openerTabId;
  const stored = await chrome.storage?.session.get(null);
  const records = Object.entries(stored || {})
    .filter(([id]) => id.startsWith("listing:"))
    .map(([, value]) => value);
  const listing = [
    stored?.[key],
    stored?.[parentKey],
    ...records.filter((r) => /[0-9]{4,}/.test(new URL(r.url).pathname)),
  ].find(
    (record) =>
      record &&
      (sameListing(record, page.url, bank.owner) ||
        (record.owner === bank.owner &&
          record.expires > Date.now() &&
          record.confirmedDocument === target.documentIds[0] &&
          record.confirmedPath === new URL(page.url).pathname)),
  );
  if (listing && !stored[key])
    await chrome.storage.session.set({ [key]: listing });
  const company =
    listing?.company || (page.amazon ? "Amazon" : page.company || host);
  const role = listing?.role || page.role;
  byId("role").textContent = role;
  const path = new URL(page.url);
  const jobUrl =
    page.amazon ||
    (host === "jobs.lever.co" &&
      /^\/[\w-]+\/[a-f0-9-]{36}(?:\/apply)?\/?$/i.test(path.pathname)) ||
    (/^(?:job-)?boards\.greenhouse\.io$/.test(host) &&
      /^\/[\w-]+\/jobs\/\d+\/?$/.test(path.pathname))
      ? path.origin + path.pathname
      : "";
  const context = { owner: bank.owner, company, role, jobUrl };
  const identity = {
    url: page.url,
    title: page.title,
    heading: page.heading,
    role: page.role,
  };
  function verify(current, blocks) {
    if (Object.entries(identity).some(([key, value]) => current[key] !== value))
      throw Error("This step changed. Reopen Homebase.");
    if (
      protectedPage(
        { company, url: page.url, blocks },
        [current.text, page.company, role, listing?.description].join(" "),
      )
    )
      throw Error("Employer protection stopped autofill.");
  }
  verify(page, bank.blocks);
  // A redirect or new window can lose the opener. Require the user to
  // confirm the listing if the form itself has no matching posting ID.
  const picker = byId("listings");
  if (!listing && picker && stored) {
    const choices = Object.entries(stored)
      .filter(
        ([id, r]) =>
          id.startsWith("listing:") &&
          r?.owner === bank.owner &&
          r.expires > Date.now() &&
          r.description &&
          !protectedPage({ ...r, blocks: bank.blocks }, r.description),
      )
      .sort(
        ([a, x], [b, y]) =>
          Number(b === key || b === parentKey) -
            Number(a === key || a === parentKey) || y.expires - x.expires,
      );
    const seen = new Set();
    for (const [, record] of choices) {
      if (seen.has(record.url) || seen.size >= 5) continue;
      seen.add(record.url);
      picker.hidden = false;
      const select = element(
        "button",
        "Use " + record.company + " · " + record.role,
        picker,
      );
      select.onclick = async () => {
        try {
          await check();
          await chrome.storage.session.set({
            [key]: {
              ...record,
              confirmedPath: new URL(page.url).pathname,
              confirmedDocument: target.documentIds[0],
            },
          });
          location.reload();
        } catch (e) {
          fail(e);
        }
      };
    }
  }
  async function check() {
    const latest = await call({});
    if (latest.owner !== bank.owner)
      throw Error("Homebase account changed. Reopen the extension.");
    const current = await run("check");
    verify(current, latest.blocks);
    return current;
  }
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
  byId("title").value = role;
  const jd = byId("jd");
  const jdText = byId("jd-text");
  let jobDescription = listing?.description || page.description || "";
  let refreshDrafts = async () => {};
  let regenerateResume = async () => {};
  jd.hidden = false;
  if (!jobDescription) jd.open = true;
  if (listing?.description)
    jd.querySelector("summary").textContent = "Job description · Homebase";
  if (jobDescription) jdText.value = jobDescription;
  action(byId("jd-refresh"), async () => {
    jobDescription = jdText.value.trim().slice(0, 6000);
    if (!jobDescription) throw Error("Paste a job description first.");
    notify("Updating drafts with your job description…");
    await Promise.all([refreshDrafts(), regenerateResume()]);
    notify("Updated drafts and résumé using your job description.");
  });
  const ask = byId("ask");
  ask.hidden = false;
  if (!page.labels.length) ask.open = true;
  const manualQ = byId("manual-q");
  const manualChoices = byId("manual-choices");
  const manualA = byId("manual-a");
  const manualOut = byId("manual-out");
  action(byId("ask-btn"), async () => {
    const question = manualQ.value.trim();
    if (!question) throw Error("Enter a question first.");
    const choices = [
      ...new Set(
        (manualChoices?.value || "")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      ),
    ];
    if (choices.length > 80)
      throw Error("Keep dropdown options to 80 or fewer.");
    notify("Drafting answer with Gemini…");
    const response = await call({
      ...context,
      action: "draft",
      description: jobDescription,
      questions: [
        {
          id: "manual",
          question,
          ...(choices.length ? { choices } : {}),
          answer: "",
        },
      ],
    });
    const draft = response.answers?.[0]?.answer?.trim() || "";
    if (!draft) {
      throw Error(
        choices.length
          ? "Couldn’t pick a valid option from those choices. Check the options or try rephrasing."
          : "Couldn’t draft an answer for that question. Check if it’s sensitive or try rephrasing.",
      );
    }
    manualA.value = draft;
    manualOut.hidden = false;
    notify(
      choices.length
        ? "Picked the best matching option. Review, copy, or save it to your bank."
        : "Review the draft answer, copy it, or save it to your bank.",
    );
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
  function updateCounts(drafts, blank, ready = 0) {
    byId("ready").textContent = String(ready);
    byId("filled").textContent = String(reviewed);
    byId("drafted").textContent = String(drafts);
    byId("remaining").textContent = String(blank);
  }
  updateCounts(0, page.labels.length);
  async function resume() {
    const section = element("section", "", byId("file"));
    const row = element("div", "", section, "row");
    element("strong", "One-page résumé", row);
    const info = element("p", "Preparing PDF…", section);
    const actions = element("div", "", section);
    let currentFile = null;
    let downloadLink = null;
    let sourceLabel = null;
    let attachButton = null;
    const retry = element("button", "Retry PDF", actions);
    retry.hidden = true;
    action(retry, async () => {
      await check();
      await regenerateResume();
    });
    let generation = 0;
    const loadResume = async () => {
      const id = ++generation;
      retry.hidden = true;
      if (downloadLink) {
        URL.revokeObjectURL(downloadLink.href);
        downloadLink.hidden = true;
      }
      if (attachButton) attachButton.hidden = true;
      if (sourceLabel) sourceLabel.textContent = "";
      try {
        const file = await call({
          ...context,
          action: "resume",
          company: byId("company").value.trim() || company,
          role: byId("title").value.trim() || role,
          description: jobDescription,
        });
        if (id !== generation) return;
        if (!file.pdf?.startsWith("JVBER"))
          throw Error(
            "No PDF returned. Reload Career and check the extension version.",
          );
        currentFile = file;
        const bytes = Uint8Array.from(atob(file.pdf), (v) => v.charCodeAt(0));
        const href = URL.createObjectURL(
          new Blob([bytes], { type: "application/pdf" }),
        );
        if (!downloadLink) downloadLink = element("a", "Download PDF", row);
        downloadLink.href = href;
        downloadLink.hidden = false;
        downloadLink.download = file.name;
        info.textContent = file.name;
        if (!sourceLabel) sourceLabel = element("small", file.source, section);
        else sourceLabel.textContent = file.source;
        if (!page.hasResume) {
          info.textContent =
            file.name + " · Download and choose this PDF on the application.";
          return;
        }
        if (!attachButton) {
          attachButton = element("button", "Attach résumé", actions, "primary");
          action(attachButton, async () => {
            if (!(await check()).hasResume)
              throw Error("The upload field changed. Check the résumé step.");
            notify("Attaching PDF…");
            const result = await run({
              ...identity,
              file: { name: currentFile.name, pdf: currentFile.pdf },
            });
            attachButton.hidden = true;
            info.textContent = result.shown
              ? "Filename shown · " + currentFile.name
              : "Check the attachment on the application. Upload could not be confirmed.";
            notify("Review your attachment before continuing.", !result.shown);
          });
        }
        attachButton.hidden = false;
      } catch (error) {
        if (id !== generation) return;
        retry.hidden = false;
        info.textContent =
          "Couldn’t prepare this PDF. Check Career and try again.";
        throw error;
      }
    };
    regenerateResume = async () => {
      info.textContent = "Tailoring PDF…";
      await loadResume();
    };
    await loadResume();
  }
  function coverLetter() {
    if (!byId("file")) return;
    const section = element("section", "", byId("file"));
    const row = element("div", "", section, "row");
    element("strong", "Cover letter", row);
    const info = element(
      "p",
      jobDescription
        ? "Ready to draft from your Experience Bank and description."
        : "Add a job description above for a tailored letter, or draft from your Experience Bank.",
      section,
    );
    const sourceEl = element("small", "", section);
    const controls = element("div", "", section, "row");
    const generate = element("button", "Draft cover letter", controls);
    const preview = element("textarea", "", section);
    preview.readOnly = true;
    preview.rows = 9;
    preview.hidden = true;
    preview.setAttribute("aria-label", "Cover letter preview");
    const copy = element("button", "Copy letter", controls);
    copy.hidden = true;
    action(copy, async () => {
      await navigator.clipboard.writeText(preview.value);
      notify("Cover letter copied.");
    });
    let downloadLink = null;
    let attachButton = null;
    let currentFile = null;
    action(generate, async () => {
      jobDescription = jdText.value.trim().slice(0, 6000);
      await check();
      notify("Drafting cover letter with Gemini…");
      const file = await call({
        ...context,
        action: "cover-letter",
        company: byId("company").value.trim() || company,
        role: byId("title").value.trim() || role,
        description: jobDescription,
      });
      sourceEl.textContent = file.source || "";
      preview.value = file.text || "";
      preview.hidden = copy.hidden = !file.text;
      if (downloadLink) {
        URL.revokeObjectURL(downloadLink.href);
        downloadLink.hidden = true;
      }
      if (attachButton) attachButton.hidden = true;
      if (!file.pdf?.startsWith("JVBER")) {
        info.textContent = "PDF unavailable";
        throw Error(
          file.text
            ? "Your draft is ready to copy. PDF rendering failed."
            : "Couldn’t generate a cover letter PDF.",
        );
      }
      currentFile = file;
      const bytes = Uint8Array.from(atob(file.pdf), (v) => v.charCodeAt(0));
      const href = URL.createObjectURL(
        new Blob([bytes], { type: "application/pdf" }),
      );
      if (!downloadLink) downloadLink = element("a", "Download PDF", row);
      downloadLink.href = href;
      downloadLink.download = file.name;
      info.textContent = file.name;
      downloadLink.hidden = false;
      generate.textContent = "Regenerate";
      if (!page.hasCoverLetter) {
        notify("Review your letter, then copy the text or download the PDF.");
        return;
      }
      if (!attachButton) {
        attachButton = element(
          "button",
          "Attach cover letter",
          controls,
          "primary",
        );
        action(attachButton, async () => {
          if (!(await check()).hasCoverLetter)
            throw Error(
              "The upload field changed. Check the cover letter field.",
            );
          notify("Attaching cover letter…");
          const result = await run({
            ...identity,
            file: {
              target: "cover-letter",
              name: currentFile.name,
              pdf: currentFile.pdf,
            },
          });
          attachButton.hidden = true;
          info.textContent = result.shown
            ? "Filename shown · " + currentFile.name
            : "Check the attachment on the application. Upload could not be confirmed.";
          notify("Review your attachment before continuing.", !result.shown);
        });
      } else {
        attachButton.hidden = false;
      }
      notify("Review your cover letter before attaching.");
    });
  }
  async function questions() {
    if (!page.labels.length) return;
    const fields = page.labels;
    const lookup = fields.map(field=>({ ...field, bankQuestion: /years? of (?:relevant |related )?(?:work |professional )?experience.*(?:position|role|job)/i.test(field.label) ? role+" — "+field.label : field.label }));
    const lookupBank = bank.fields.slice();
    for (const f of lookup) {
      if(f.bankQuestion === f.label) continue;
      const entry = bank.fields.find(([q])=>q===f.bankQuestion);
      if(entry)lookupBank.push([f.label,entry[1]]);
    }
    const missing = reviewRows(lookup, lookupBank, [], bank.work, company)
      .filter(f=>!f.factual && !f.value)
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
            description: jobDescription,
            questions: missing.slice(i, i + 20),
          });
          ai.push(...(response.answers ?? []));
        } catch {
          // A drafting failure must not hide answers already in the bank.
          break;
        }
      }
    }
    const prepared = reviewRows(lookup, lookupBank, ai, bank.work, company);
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
        const badge=element("span", f.source, row);
        const saveLabel = element("label", "", row);
        const save = element("input", "", saveLabel);
        save.type = "checkbox";
        if (f.employment) {
          saveLabel.hidden = true;
          if (!f.value) element("span", "Edit in Experience Bank", row);
        } else saveLabel.append(" Save to bank");
        return { f, input, save, section, badge };
      });
    const savedOnly = byId("saved-only");
    const savedAnswer = (r) =>
      r.f.source === "Saved" && r.input.value === r.f.value && !!r.f.value;
    const tally = () => {
      savedOnly.hidden = !rows.some(savedAnswer);
      updateCounts(
        rows.filter((r) => r.f.source === "Gemini" && r.input.value.trim())
          .length,
        rows.filter((r) => !r.input.value.trim()).length,
        rows.filter((r) => r.f.source !== "Gemini" && r.input.value.trim())
          .length,
      );
    };
    tally();
    refreshDrafts = async () => {
      const pending = rows
        .filter(
          (r) =>
            !r.f.factual &&
            !r.input.value.trim() &&
            r.f.source !== "Saved" &&
            !/\b(race|racial|ethnic\w*|hispanic|latino|gender|veteran|disabilit\w*|pronouns?|linkedin|website|github)\b/i.test(
              r.f.label,
            ),
        )
        .map((r) => ({
          id: String(r.f.index),
          question: r.f.label,
          choices: r.f.choices,
          answer: "",
        }));
      if (!pending.length) return;
      for (let i = 0; i < pending.length; i += 20) {
        const response = await call({
          ...context,
          action: "draft",
          description: jobDescription,
          questions: pending.slice(i, i + 20),
        });
        const norm = (s) =>
          (s || "")
            .normalize("NFKD")
            .replace(/\p{M}/gu, "")
            .replace(/[’‘]/g, "'")
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();
        for (const ans of response.answers ?? []) {
          const hit = rows.find(
            (r) => String(r.f.index) === ans.id && !r.input.value.trim(),
          );
          if (!hit) continue;
          const val = hit.f.choices.length
            ? hit.f.choices.find((c) => norm(c) === norm(ans.answer)) || ""
            : ans.answer;
          if (!val) continue;
          hit.input.value = val;
          hit.f.source = "Gemini";
          hit.badge.textContent="Gemini";
          hit.section.dataset.source="Gemini";
        }
      }
      tally();
    };
    byId("questions").addEventListener("input", tally);
    byId("questions").addEventListener("change", tally);
    const apply = byId("apply");
    apply.hidden = false;
    action(savedOnly, () => fill(true));
    action(apply, () => fill(false));
    async function fill(onlySaved) {
      const matches = [],
        save = [];
      for (const row of rows) {
        if (onlySaved && !savedAnswer(row)) continue;
        const { f, input, save: checkbox } = row;
        const value = input.value.trim();
        if (!value) continue;
        if (/\[(add|insert|provide|enter|your)\b/i.test(value))
          throw Error(
            "Replace the bracketed placeholder or clear that answer.",
          );
        matches.push({ ...f, value });
        if (!onlySaved && checkbox.checked)
          save.push({ question: f.bankQuestion || f.label, answer: value });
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
      const confirmed = new Set(result.filledIndexes);
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i];
        if (confirmed.has(row.f.index)) {
          row.section.remove();
          rows.splice(i, 1);
        } else if (matches.some((m) => m.index === row.f.index)) {
          if (!onlySaved) row.save.checked = false;
          if (!row.warning)
            row.warning = element(
              "small",
              "Couldn’t verify. Check this field or retry.",
              row.section,
            );
        }
      }
      reviewed += confirmed.size;
      tally();
      apply.hidden = !rows.length;
      notify(
        (save.length ? "Saved to bank. " : "") +
          "Verified " +
          confirmed.size +
          " of " +
          matches.length +
          (confirmed.size === matches.length
            ? ". Review the form before continuing."
            : ". Check highlighted answers or retry."),
        confirmed.size !== matches.length,
      );
    }
  }
  const pdf = resume();
  coverLetter();
  const results = await Promise.allSettled([pdf, questions()]);
  const failure = results.find((r) => r.status === "rejected");
  if (failure) throw failure.reason;
  notify(
    page.labels.length
      ? "Review answers. Clear any you want to skip."
      : page.hasResume || page.hasCoverLetter
        ? "Review your document before attaching."
        : "No empty supported fields. Check the form before continuing.",
  );
}
byId("refresh").onclick = () => location.reload();
start().catch(fail);
