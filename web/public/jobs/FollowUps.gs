// Add this file to your existing Homebase Jobs project. Do not replace Code.gs.
function setupFollowUps() {
  const count = syncFollowUps();
  if (count === null)
    throw Error(
      "Enable Gmail follow-up drafts in Career and check your Jobs pairing.",
    );
  if (
    !ScriptApp.getProjectTriggers().some(
      (t) => t.getHandlerFunction() === "syncFollowUps",
    )
  ) {
    ScriptApp.newTrigger("syncFollowUps").timeBased().everyHours(1).create();
  }
  console.log(
    "Gmail drafts created: " + count + ". Follow-ups will be checked hourly.",
  );
}

function stopFollowUps() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "syncFollowUps")
    .forEach((t) => ScriptApp.deleteTrigger(t));
}

function followUpAddress_(value) {
  const match = String(value || "")
    .trim()
    .match(/^(?:[^<>@,;\r\n]*<([^<>\s]+)>|([^<>\s]+))$/);
  if (!match) return "";
  const email = match[1] || match[2];
  if (
    !/^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ||
    /no[._-]?reply|do[._-]?not[._-]?reply|mailer[._-]?daemon|notifications?@|bounces?@|automated@|no[._-]?response/i.test(
      email,
    )
  )
    return "";
  return email;
}

function followUpReply_(item, messages, label, me) {
  if (
    !messages ||
    !messages.length ||
    messages.some((m) => (m.labelIds || []).includes("DRAFT"))
  )
    return null;
  const last = messages[messages.length - 1];
  const labels = last.labelIds || [];
  if (
    last.id !== item.message ||
    last.threadId !== item.thread ||
    !labels.includes(label) ||
    labels.some((l) => ["SENT", "SPAM", "TRASH"].includes(l)) ||
    !(Date.now() - Number(last.internalDate) >= 7 * 86400000)
  )
    return null;
  const headers = last.payload.headers;
  const get = (name) =>
    (headers.find((h) => h.name.toLowerCase() === name) || {}).value || "";
  const recipient = followUpAddress_(get("reply-to") || get("from"));
  const id = get("message-id").trim();
  const subject = get("subject");
  if (
    !recipient ||
    recipient.toLowerCase() === me.toLowerCase() ||
    !/^<[^<>\s]+@[^<>\s]+>$/.test(id) ||
    !subject ||
    /[\r\n]/.test(subject) ||
    get("list-unsubscribe") ||
    /^(?:bulk|list|junk)$/i.test(get("precedence"))
  )
    return null;
  const refs = (get("references").match(/<[^<>\s]+@[^<>\s]+>/g) || []).slice(
    -6,
  );
  const b64 = (text) => Utilities.base64Encode(text, Utilities.Charset.UTF_8);
  const title = Array.from(subject)
    .reduce(
      (chunks, char) => {
        if (chunks[chunks.length - 1].length >= 14) chunks.push("");
        chunks[chunks.length - 1] += char;
        return chunks;
      },
      [""],
    )
    .map((chunk) => "=?UTF-8?B?" + b64(chunk) + "?=")
    .join("\r\n ");
  const raw = [
    "To: " + recipient,
    "Subject: " + title,
    "In-Reply-To: " + id,
    "References: " + refs.concat(id).join("\r\n "),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(item.body.replace(/\r?\n/g, "\r\n"))
      .match(/.{1,76}/g)
      .join("\r\n"),
  ].join("\r\n");
  return {
    message: {
      threadId: item.thread,
      raw: Utilities.base64EncodeWebSafe(raw, Utilities.Charset.UTF_8),
    },
  };
}

function syncFollowUps() {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(10000))
    throw Error("Jobs sync is running. Try again shortly.");
  try {
    const props = PropertiesService.getUserProperties();
    const key = props.getProperty("key");
    if (!key) return null;
    const response = UrlFetchApp.fetch(
      "https://tools.ethanbonsall.com/api/career/follow-ups",
      {
        method: "post",
        contentType: "application/json",
        payload: JSON.stringify({ key }),
        followRedirects: false,
        muteHttpExceptions: true,
      },
    );
    if (response.getResponseCode() === 403) return null;
    if (response.getResponseCode() !== 200)
      throw Error("Homebase follow-up check unavailable.");
    const label = jobsLabel();
    const me = Gmail.Users.getProfile("me").emailAddress;
    let created = 0;
    for (const item of JSON.parse(response.getContentText())) {
      const flag = "followup_" + item.message;
      if (props.getProperty(flag)) continue;
      let thread;
      try {
        thread = Gmail.Users.Threads.get("me", item.thread, {
          format: "metadata",
          metadataHeaders: [
            "From",
            "Subject",
            "Reply-To",
            "Message-ID",
            "References",
            "List-Unsubscribe",
            "Precedence",
          ],
          fields: "messages(id,threadId,internalDate,labelIds,payload/headers)",
        });
      } catch (error) {
        if (/not found|404/i.test(String(error))) continue;
        throw error;
      }
      const reply = followUpReply_(item, thread.messages, label, me);
      if (!reply) continue;
      Gmail.Users.Drafts.create(reply, "me");
      props.setProperty(flag, "1");
      created++;
    }
    return created;
  } finally {
    lock.releaseLock();
  }
}
