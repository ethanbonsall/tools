import { inspectForm, fill, target, protectedPage } from "./review.mjs";

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (
    sender.frameId !== 0 ||
    sender.origin !== "https://tools.ethanbonsall.com" ||
    new URL(sender.url).pathname !== "/career"
  )
    return;
  openReview(request).then(respond, () =>
    respond({
      error:
        "Couldn’t verify the application or upload. Check the employer tab.",
    }),
  );
  return true;
});

async function openReview(data) {
  const url = target(data.url);
  const transcript =
    data.transcript &&
    typeof data.transcript === "object" &&
    data.transcript.pdf?.startsWith("JVBER") &&
    data.transcript.pdf.length <= 7000000 &&
    typeof data.transcript.name === "string" &&
    /\.pdf$/i.test(data.transcript.name) &&
    data.transcript.name.length <= 120
      ? { pdf: data.transcript.pdf, name: data.transcript.name }
      : null;
  if (
    !url ||
    url !== data.url ||
    !data.pdf?.startsWith("JVBER") ||
    data.pdf.length > 4000000 ||
    !Array.isArray(data.blocks) ||
    !data.company ||
    protectedPage(data, "") ||
    (data.transcript !== undefined && data.transcript !== null && !transcript)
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
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, documentIds: [check.documentId] },
      func: fill,
      args: [check.result.url, data.fields, data.pdf, data.name, transcript],
    });
    return result;
  }
  throw Error();
}
