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

function followUpReply_(item, messages, label, me, lookup) {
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
  let recipient = followUpAddress_(get("reply-to") || get("from"));
  const id = get("message-id").trim();
  const subject = get("subject");
  if (
    recipient.toLowerCase() === me.toLowerCase() ||
    !/^<[^<>\s]+@[^<>\s]+>$/.test(id) ||
    !subject ||
    /[\r\n]/.test(subject) ||
    /^(?:bulk|list|junk)$/i.test(get("precedence"))
  )
    return null;
  let separate = false;
  if (
    get("list-unsubscribe") ||
    !recipient ||
    /^(?:support|help|privacy|security|info|alerts?|updates?|system|admin|donotreply)@/i.test(
      recipient,
    )
  ) {
    if (!lookup) return null;
    recipient = lookup();
    if (!recipient || recipient.toLowerCase() === me.toLowerCase()) return null;
    separate = true;
  }
  const refs = (get("references").match(/<[^<>\s]+@[^<>\s]+>/g) || []).slice(
    -6,
  );
  const b64 = (text) => Utilities.base64Encode(text, Utilities.Charset.UTF_8);
  const title = Array.from(
    separate
      ? (
          "Following up on my " +
          item.role +
          " application at " +
          item.company
        ).replace(/[\r\n]/g, " ")
      : subject,
  )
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
    ...(separate
      ? []
      : ["In-Reply-To: " + id, "References: " + refs.concat(id).join("\r\n ")]),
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
      ...(separate ? {} : { threadId: item.thread }),
      raw: Utilities.base64EncodeWebSafe(raw, Utilities.Charset.UTF_8),
    },
  };
}

function checkFollowUps() {
  if (runFollowUps_(true) === null)
    throw Error("Check the Gmail pairing and Auto-draft follow-ups setting.");
}

function syncFollowUps() {
  return runFollowUps_(false);
}

function runFollowUps_(preview) {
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
    const start = Date.now();
    const items = JSON.parse(response.getContentText());
    console.log(
      items.length +
        " eligible linked applications" +
        (preview ? " (preview only)" : ""),
    );
    for (const item of items) {
      const report = (reason) =>
        console.log(item.company + " / " + item.role + " — " + reason);
      if (Date.now() - start > 200000) break;
      const flag = "followup_" + item.message;
      const tried = "lookup_" + item.message;
      if (props.getProperty(flag)) {
        report("Draft previously created");
        continue;
      }
      if (!preview && Number(props.getProperty(tried)) > Date.now()) {
        report("Waiting for next contact check");
        continue;
      }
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
      let source = "original reply address";
      let reason = "Thread not eligible or already has a draft";
      const reply = followUpReply_(item, thread.messages, label, me, () => {
        reason = "No unique recruiting contact";
        const address = findRecruiter_(
          item,
          thread.messages,
          label,
          me,
          (result) => {
            source = reason = result;
          },
        );
        if (!preview && !address)
          props.setProperty(tried, String(Date.now() + 86400000));
        return address;
      });
      if (!reply) {
        report(reason);
        continue;
      }
      if (item.company && item.role) {
        const terms = [item.company, item.role].map(
          (t) => '"' + t.replace(/[^a-zA-Z0-9 ]/g, " ").trim() + '"',
        );
        const prior = Gmail.Users.Messages.list("me", {
          q: "newer_than:30d {in:drafts in:sent} " + terms.join(" "),
          maxResults: 1,
          fields: "messages/id",
        });
        if (prior.messages?.length) {
          report("Existing draft or recent outgoing message");
          continue;
        }
      }
      if (preview) {
        report("Would create draft using " + source);
        continue;
      }
      Gmail.Users.Drafts.create(reply, "me");
      report("Created Gmail draft using " + source);
      props.setProperty(flag, "1");
      created++;
    }
    return created;
  } finally {
    lock.releaseLock();
  }
}

// Only consider a corporate domain observed in Jobs mail. Never construct
// addresses or follow arbitrary links, redirects, or tracking parameters.
function employerDomain_(company, value) {
  const name = company
    .toLowerCase()
    .replace(/\b(?:incorporated|inc|corp|corporation|llc|ltd|limited)\.?$/, "")
    .replace(/[^a-z0-9]/g, "");
  const match = value
    .toLowerCase()
    .match(/(?:^|\.)([a-z0-9-]+)\.(com|org|net|edu|us|io|ai|co)$/);
  if (
    !match ||
    name.length < 3 ||
    match[1].replace(/-/g, "") !== name ||
    /^(gmail|yahoo|hotmail|outlook|icloud|example|localhost|greenhouse|lever|workday|linkedin|ashbyhq)$/.test(
      name,
    )
  )
    return "";
  return match[1] + "." + match[2];
}

function recruitingContacts_(text, item, website) {
  const found = new Set();
  const clean = text
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ");
  for (const m of clean.matchAll(/[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)) {
    const email = followUpAddress_(m[0]).toLowerCase();
    if (!email || !employerDomain_(item.company, email.split("@")[1])) continue;
    const near = clean.slice(
      Math.max(0, m.index - 120),
      m.index + email.length + 95,
    );
    if (
      /accommodat|accessibility|disabilit|fraud|scam|privacy|unsubscribe|do not (?:email|contact)|technical support|media inquiries|no unsolicited/i.test(
        near,
      )
    )
      continue;
    if (
      /^(support|info|privacy|admin|help|security|press|alerts?|hris|legal|benefits|accessibility|accommodations?)@/i.test(
        email,
      )
    )
      continue;
    const team =
      /^(?:talent|recruitment|recruiting|careers|jobs|hiring|talentacquisition|campusrecruiting)@/i.test(
        email,
      );
    const recruiter =
      /\b(?:recruiter|recruiting|talent acquisition|hiring manager|recruitment)\b/i.test(
        near,
      );
    if (
      !team &&
      (!recruiter ||
        (website && !near.toLowerCase().includes(item.role.toLowerCase())))
    )
      continue;
    if (
      website &&
      !/\b(?:contact|questions|email|reach out|inquiries)\b/i.test(near)
    )
      continue;
    found.add(email);
  }
  return [...found];
}

function careersContacts_(domain, item) {
  if (
    !/^[a-z0-9-]+\.[a-z]+$/.test(domain) ||
    employerDomain_(item.company, domain) !== domain
  )
    return [];
  for (const path of [
    domain + "/careers",
    "www." + domain + "/careers",
    "careers." + domain + "/",
  ]) {
    try {
      const response = UrlFetchApp.fetch("https://" + path, {
        followRedirects: false,
        muteHttpExceptions: true,
      });
      if (response.getResponseCode() !== 200) continue;
      const html = response.getContentText().slice(0, 500000);
      if (!/\b(?:careers|job openings|join our team)\b/i.test(html)) continue;
      const contacts = recruitingContacts_(html, item, true);
      if (contacts.length) return contacts;
    } catch {
      continue;
    }
  }
  return [];
}

function findRecruiter_(item, messages, label, me, report = () => {}) {
  if (!item.company || !item.role) return "";
  const domains = new Set(),
    contacts = new Set();
  const header = (msg, key) =>
    (msg.payload.headers.find((h) => h.name.toLowerCase() === key) || {})
      .value || "";
  const record = (msg, sameThread) => {
    const labels = msg.labelIds || [];
    if (
      !labels.includes(label) ||
      labels.some((l) => ["SENT", "SPAM", "TRASH", "DRAFT"].includes(l)) ||
      (header(msg, "list-unsubscribe") && !sameThread)
    )
      return;
    const from = header(msg, "from"),
      subject = header(msg, "subject");
    const text = [subject, from, msg.snippet || ""].join(" ");
    const lower = text.toLowerCase();
    if (
      !sameThread &&
      (!lower.includes(item.company.toLowerCase()) ||
        !lower.includes(item.role.toLowerCase()) ||
        /job alert|recommended jobs|unfortunately|not selected|other candidates|position (?:closed|filled)/i.test(
          text,
        ))
    )
      return;
    for (const m of text.matchAll(/(?:@|https:\/\/)([a-z0-9.-]+)/gi)) {
      const domain = employerDomain_(item.company, m[1].replace(/\.$/, ""));
      if (domain) domains.add(domain);
    }
    const email = followUpAddress_(
      header(msg, "reply-to") || from,
    ).toLowerCase();
    if (
      email &&
      employerDomain_(item.company, email.split("@")[1]) &&
      /recruiter|talent acquisition|recruiting|interview|hiring manager/i.test(
        text,
      ) &&
      !/^(?:support|help|privacy|admin|info|alerts?|security|updates?)@/i.test(
        email,
      )
    )
      contacts.add(email);
    for (const addr of recruitingContacts_(text, item, false))
      contacts.add(addr);
  };
  const quote = (s) => '"' + s.replace(/["\\\r\n]/g, " ").slice(0, 120) + '"';
  const recent = Gmail.Users.Messages.list("me", {
    labelIds: [label],
    q: "newer_than:45d " + quote(item.company) + " " + quote(item.role),
    maxResults: 12,
    fields: "messages/id,nextPageToken",
  });
  if (recent.nextPageToken) return "";
  const ids = new Set(
    messages
      .filter((m) => (m.labelIds || []).includes(label))
      .slice(-8)
      .map((m) => m.id),
  );
  for (const msg of recent.messages || []) ids.add(msg.id);
  for (const id of ids) {
    const msg = Gmail.Users.Messages.get("me", id, {
      format: "full",
      fields: "threadId,internalDate,labelIds,snippet,payload/headers",
    });
    if (
      msg.threadId !== item.thread &&
      Number(msg.internalDate) >
        Number(messages[messages.length - 1].internalDate)
    )
      return "";
    const position = (msg.snippet || "").match(/\bposition:\s*([^.,;]+)/i);
    if (
      id === item.message &&
      position &&
      position[1].trim().length >= 5 &&
      !position[1].toLowerCase().startsWith(item.role.toLowerCase()) &&
      !item.role.toLowerCase().startsWith(position[1].trim().toLowerCase())
    ) {
      report("Role mismatch in confirmation");
      return "";
    }
    record(msg, msg.threadId === item.thread);
  }
  contacts.delete(me.toLowerCase());
  if (contacts.size) {
    report(contacts.size === 1 ? "Jobs email" : "Multiple possible contacts");
    return contacts.size === 1 ? [...contacts][0] : "";
  }
  if (domains.size !== 1) {
    report("No unique employer website identified from Jobs mail");
    return "";
  }
  const publicContacts = careersContacts_([...domains][0], item);
  report(
    publicContacts.length === 1
      ? "public careers page"
      : "No unique contact on public careers pages",
  );
  return publicContacts.length === 1 ? publicContacts[0] : "";
}
