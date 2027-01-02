import { listingRecord } from "./listing.mjs";
import {
  inspectForm,
  fill,
  target,
  protectedPage,
  isTranscriptField,
} from "./review.mjs";

// Chrome invalidates content scripts on extension updates. Restore the
// Career bridge without reloading the user's unsaved Homebase edits.
chrome.runtime.onInstalled?.addListener(async () => {
  const tabs = await chrome.tabs.query({
    url: "https://tools.ethanbonsall.com/career*",
  });
  for (const tab of tabs) {
    if (!tab.id || !tab.url || new URL(tab.url).pathname !== "/career")
      continue;
    await chrome.scripting
      .executeScript({
        target: { tabId: tab.id },
        files: ["bridge.js"],
      })
      .catch(() => {});
  }
});

chrome.tabs?.onRemoved?.addListener((id) =>
  chrome.storage.session.remove("listing:" + id),
);
async function openListing(input, background = false) {
  const record = listingRecord(input);
  const tab = await chrome.tabs.create({
    url: record.url,
    active: !background,
  });
  await chrome.storage.session
    .set({ ["listing:" + tab.id]: record })
    .catch(() => {});
  return tab;
}

// A separate panel instance per tab prevents drafts crossing applications.
async function openPanel(tab, prepareOnly = false) {
  if (!tab?.id || !tab.url?.startsWith("https://")) return false;
  const tabId = tab.id;
  const origin = new URL(tab.url).origin;
  const path =
    "popup.html?tab=" +
    tabId +
    "&origin=" +
    encodeURIComponent(origin) +
    "&path=" +
    encodeURIComponent(new URL(tab.url).pathname);
  if (prepareOnly) {
    await chrome.sidePanel.setOptions({ tabId, path, enabled: true });
    return true;
  }
  // Dispatch open in the original click task to preserve user activation.
  await Promise.all([
    chrome.sidePanel.setOptions({ tabId, path, enabled: true }),
    chrome.sidePanel.open({ tabId }),
  ]);
  return true;
}
chrome.action.onClicked.addListener((tab) => {
  openPanel(tab).catch(() =>
    chrome.action.setBadgeText({ tabId: tab.id, text: "!" }),
  );
});

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (
    ["open-panel", "prepare-panel"].includes(request?.type) &&
    sender.frameId === 0 &&
    sender.id === chrome.runtime.id &&
    sender.url === sender.tab?.url &&
    (target(sender.url) || sender.origin === "https://atoz.amazon.work")
  ) {
    openPanel(sender.tab, request.type === "prepare-panel").then(respond, () =>
      respond(false),
    );
    return true;
  }
  if (
    sender.frameId !== 0 ||
    sender.origin !== "https://tools.ethanbonsall.com" ||
    new URL(sender.url).pathname !== "/career"
  )
    return;
  if (request.type === "open-listing") {
    openListing(request.listing, request.background).then(
      () => respond(true),
      () => respond(false),
    );
    return true;
  }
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
  const tab = data.role
    ? await openListing(data)
    : await chrome.tabs.create({ url });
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
