import {
  inspectForm,
  fill,
  target,
  protectedPage,
  isTranscriptField,
} from "./review.mjs";

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (
    sender.frameId !== 0 ||
    sender.origin !== "https://tools.ethanbonsall.com" ||
    new URL(sender.url).pathname !== "/career"
  )
    return;
  openReview(request, sender).then(respond, () =>
    respond({
      error:
        "Couldn’t verify the application or upload. Check the employer tab.",
    }),
  );
  return true;
});

async function openReview(data, sender) {
  const url = target(data.url);
  let transcript = null;
  if (
    !url ||
    url !== data.url ||
    !data.pdf?.startsWith("JVBER") ||
    data.pdf.length > 4000000 ||
    !Array.isArray(data.blocks) ||
    !data.company ||
    protectedPage(data, "") ||
    data.transcript != null ||
    !data.owner
  )
    throw Error();
  const tab = await chrome.tabs.create({ url });
  const until = Date.now() + 25000;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const page = await chrome.tabs.get(tab.id);
    if (page.status !== "complete") continue;
    if (target(page.url) !== url) throw Error();
    const [check] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: inspectForm,
    });
    if (!check.documentId || target(check.result.url) !== url) throw Error();
    if (!check.result.ready) continue;
    if (protectedPage(data, check.result.text))
      return { error: "Employer protection stopped autofill." };
    if (check.result.transcriptLabels.some(isTranscriptField)) {
      const doc = await chrome.tabs.sendMessage(
        sender.tab.id,
        {
          type: "transcript",
          owner: data.owner,
        },
        { documentId: sender.documentId },
      );
      if (
        doc?.pdfBase64?.startsWith("JVBER") &&
        doc.pdfBase64.length <= 7000000 &&
        typeof doc.filename === "string" &&
        /\.pdf$/i.test(doc.filename) &&
        doc.filename.length <= 120
      ) {
        transcript = { pdf: doc.pdfBase64, name: doc.filename };
      } else if (!doc?.missing)
        return {
          error:
            "Couldn’t verify your transcript. Check the form before retrying.",
        };
      const [again] = await chrome.scripting.executeScript({
        target: { tabId: tab.id, documentIds: [check.documentId] },
        func: inspectForm,
      });
      if (
        again.result.url !== check.result.url ||
        protectedPage(data, again.result.text) ||
        !again.result.transcriptLabels.some(isTranscriptField)
      )
        throw Error();
    }
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, documentIds: [check.documentId] },
      func: fill,
      args: [check.result.url, data.fields, data.pdf, data.name, transcript],
    });
    return result;
  }
  throw Error();
}

import { readPage, matchPage, writePage } from "./assist.mjs";

async function assist(tab) {
  if (
    !tab.url?.startsWith("https://") ||
    new URL(tab.url).hostname === "tools.ethanbonsall.com"
  )
    return;
  const target = { tabId: tab.id };
  const [page] = await chrome.scripting.executeScript({
    target,
    func: readPage,
  });
  if (!page.documentId || page.result.url !== tab.url) return;
  target.documentIds = [page.documentId];
  const show = (message) =>
    chrome.scripting.executeScript({
      target,
      func: (text) => alert(text),
      args: [message],
    });
  const sources = await chrome.tabs.query({
    url: "https://tools.ethanbonsall.com/career*",
  });
  if (!sources.length)
    return show("Open Homebase → Career in another tab and sign in first.");
  const bank = await chrome.tabs
    .sendMessage(sources[0].id, { type: "assist" })
    .catch(() => null);
  if (!bank) return show("Reload Homebase → Career, then try again.");
  const identity = {
    company: page.result.title,
    url: tab.url,
    blocks: bank.blocks,
  };
  if (protectedPage(identity, page.result.text))
    return show("Employer protection stopped autofill.");
  const matches = matchPage(page.result.labels, bank.fields);
  if (!matches.length)
    return show(
      "No empty fields matched your saved answers. Check the questions on this page.",
    );
  const prompt =
    "Confirm this employer before filling " +
    new URL(tab.url).hostname +
    "\n" +
    page.result.title.slice(0, 120) +
    "\n\n" +
    matches.map((m) => m.label + " — " + m.value.slice(0, 120)).join("\n") +
    "\n\nFill these fields? Files and submission stay manual.";
  const [choice] = await chrome.scripting.executeScript({
    target,
    func: (message) => confirm(message),
    args: [prompt],
  });
  if (!choice.result) return;
  const [current] = await chrome.scripting.executeScript({
    target,
    func: readPage,
  });
  if (
    current.result.url !== tab.url ||
    current.result.title !== page.result.title ||
    protectedPage(identity, current.result.text)
  )
    return show("Page changed. Check the employer and try again.");
  const [done] = await chrome.scripting.executeScript({
    target,
    func: writePage,
    args: [tab.url, matches],
  });
  await show(
    "Filled " +
      done.result +
      " of " +
      matches.length +
      " matched fields. Review remaining fields and attachments. Click Homebase again on each new page.",
  );
}
chrome.action.onClicked.addListener((tab) =>
  assist(tab).catch(() => {
    chrome.action.setBadgeText({ tabId: tab.id, text: "!" }).catch(() => {});
  }),
);
