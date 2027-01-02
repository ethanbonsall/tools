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
  // A replyable sender alone does not establish who recruits for this opening.
  if (!lookup || !item.company || !item.role) return null;
  const matched = lookup();
  if (!matched || matched.toLowerCase() === me.toLowerCase()) return null;
  const separate =
    !!get("list-unsubscribe") ||
    recipient.toLowerCase() !== matched.toLowerCase();
  recipient = matched;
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
    const url = "https://tools.ethanbonsall.com/api/career/follow-ups";
    const options = {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ key }),
      followRedirects: false,
      muteHttpExceptions: true,
    };
    let response;
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        response = UrlFetchApp.fetch(url, options);
        const code = response.getResponseCode();
        if (code < 500 || attempt === 2) break;
      } catch (err) {
        lastError = err;
        if (attempt === 2) throw err;
      }
      Utilities.sleep(1500 * Math.pow(2, attempt));
    }
    if (!response) throw lastError || Error("Homebase follow-up check unavailable.");
    const statusCode = response.getResponseCode();
    if (statusCode === 403) return null;
    if (statusCode !== 200)
      throw Error("Homebase follow-up check unavailable (HTTP " + statusCode + ").");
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
      const tried = "lookup_inbox_" + item.message;
      if (props.getProperty(flag)) {
        report("Draft previously created");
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
        if (item.linkedin?.recruiter)
          console.log("  → LinkedIn recruiter search: " + item.linkedin.recruiter);
        if (item.linkedin?.hiringManager)
          console.log("  → LinkedIn hiring manager search: " + item.linkedin.hiringManager);
        continue;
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

// Read only text parts of Jobs mail, locally in Apps Script. No attachments,
// tracking links or message bodies are sent to Homebase or employer sites.
function jobMailText_(message) {
  if (!message.payload) return "";
  const text = [];
  let remaining = 120000;
  function visit(part) {
    if (!part || part.filename || part.body?.attachmentId || remaining <= 0)
      return;
    if (/^text\/(plain|html)$/i.test(part.mimeType) && part.body?.data) {
      try {
        const raw = Utilities.newBlob(
          Utilities.base64DecodeWebSafe(part.body.data),
        )
          .getDataAsString("UTF-8")
          .slice(0, remaining);
        remaining -= raw.length;
        const content = raw.replace(
          /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,
          " ",
        );
        const links = Array.from(
          content.matchAll(
            /href\s*=\s*["']https:\/\/([a-z0-9.-]+)(?:[/?#"'])/gi,
          ),
          (m) => "https://" + m[1],
        );
        text.push(
          content.replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " "),
          ...links,
        );
      } catch {
        /* Retain the available snippet. */
      }
    }
    for (const child of part.parts || []) visit(child);
  }
  visit(message.payload);
  return text.join(" ").replace(/\s+/g, " ").trim();
}

// Public endpoints only. Require supporting evidence from the confirmation
// for ambiguous brands. These are lookup locations, never assumed recipients.
function knownCareers_(company, evidence) {
  const name = company
    .toLowerCase()
    .trim()
    .replace(/,?\s+(?:inc|llc|corp)\.?$/, "");
  const entries = new Map([
    [
      "amazon",
      ["amazon.jobs", "www.amazon.jobs/en/", /@(?:mail\.)?amazon\.jobs\b/i],
    ],
    [
      "singlestore",
      ["singlestore.com", "www.singlestore.com/careers/jobs/", /singlestore/i],
    ],
    [
      "gauntlet",
      [
        "gauntlet.xyz",
        "www.gauntlet.xyz/careers",
        /early career|onchain|defi|gauntlet\.xyz/i,
      ],
    ],
    [
      "evio",
      ["evio.com", "job-boards.greenhouse.io/evio", /pharmacy|evio\.com/i],
    ],
    [
      "disco",
      [
        "disconetwork.com",
        "disconetwork.com/careers",
        /Disco Technology Inc|disconetwork\.com/i,
      ],
    ],
    [
      "steelhead technologies",
      [
        "gosteelhead.com",
        "www.gosteelhead.com/careers",
        /steelhead technologies/i,
      ],
    ],
    ["intuit", ["intuit.com", "www.intuit.com/careers/", /@intuit\.com\b/i]],
    ["ibm", ["ibm.com", "www.ibm.com/careers/", /@ibm\.com\b/i]],
  ]);
  const entry = entries.get(name);
  return entry && entry[2].test(evidence)
    ? { domain: entry[0], path: entry[1] }
    : null;
}

// Only consider a corporate domain observed in Jobs mail. Never construct
// addresses or follow arbitrary links, redirects, or tracking parameters.
function employerDomain_(company, value) {
  const name = company
    .toLowerCase()
    .replace(/\b(?:incorporated|inc|corp|corporation|llc|ltd|limited)\.?$/, "")
    .replace(/[^a-z0-9]/g, "");
  const known = knownCareers_(company, "@" + value);
  if (known && (value === known.domain || value.endsWith("." + known.domain)))
    return known.domain;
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

function matchesOpening_(text, item) {
  const normalize = (value) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9+#]+/g, " ")
      .trim();
  const id = item.role.match(
    /\b(?:id|req(?:uisition)?)\s*[:#-]?\s*(\d{4,})\b/i,
  );
  const words = " " + normalize(text) + " ";
  if (id) return words.includes(" " + id[1] + " ");
  const role = normalize(item.role);
  if (!role || !words.includes(" " + role + " ")) return false;
  const [before, after] = words.split(" " + role + " ");
  return (
    !/\b(?:senior|sr|lead|staff|principal|junior|jr|associate|intern|graduate|manager|director)$/.test(
      before,
    ) &&
    !/^(?:intern|internship|manager|lead|senior|[ivx]+|\d+|early career|new grad)\b/.test(
      after,
    )
  );
}

function individualRecruiter_(email) {
  const local = email
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return (
    !!local &&
    !/talent|recruit|^hr|^ta$|career|jobs?|hiring|apply|applicant|candidate|team|peopleops|support|privacy|admin|help|security|alerts?|updates?|office|notification|benefits|contact|info|hello|accessibility|accommodation|sales|marketing|automated|humanresources|interview|system|unmonitored|donotreply|notification/.test(
      local,
    )
  );
}

// Accept published employer recruiting mailboxes, never infer an address.
function recruitingInbox_(email) {
  return /^(?:jobs|careers|recruiting|recruitment|hiring|talent|talent[._-]?acquisition|campus[._-]?recruiting|university[._-]?recruiting|college[._-]?recruiting|early[._-]?careers?|new[._-]?grad|students?|university|campus|people|hr|recruiting[._-]?team|careers[._-]?team)@/i.test(
    email,
  );
}

function preferredContacts_(addresses) {
  const unique = [...new Set(addresses)];
  const personal = unique.filter(individualRecruiter_);
  return personal.length === 1 ? personal : unique.filter(recruitingInbox_);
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
    if (recruitingInbox_(email)) {
      if (
        !/\b(?:do not reply|unmonitored|no replies|no applications|cannot respond|no status updates|not for applications)\b/i.test(
          near,
        )
      )
        found.add(email);
      continue;
    }
    if (
      !individualRecruiter_(email) ||
      !matchesOpening_(near, item) ||
      !/\b(?:recruiter|talent acquisition (?:partner|specialist|manager)|recruiting (?:partner|manager))\b/i.test(
        near,
      )
    )
      continue;
    if (website && /(?:other openings|more jobs|related roles)/i.test(near))
      continue;
    if ((near.match(/@/g) || []).length !== 1) continue;
    found.add(email);
  }
  return [...found];
}

function careersContacts_(domain, item, known) {
  if (
    !/^[a-z0-9-]+\.[a-z]+$/.test(domain) ||
    (employerDomain_(item.company, domain) !== domain &&
      known?.domain !== domain)
  )
    return [];
  for (const path of new Set([
    ...(known ? [known.path] : []),
    domain + "/careers",
    "www." + domain + "/careers",
    "careers." + domain + "/",
  ])) {
    try {
      const response = UrlFetchApp.fetch("https://" + path, {
        followRedirects: false,
        muteHttpExceptions: true,
      });
      if (response.getResponseCode() !== 200) continue;
      const html = response.getContentText().slice(0, 500000);
      if (!/\b(?:careers|job openings|join our team)\b/i.test(html)) continue;
      const contacts = preferredContacts_(
        recruitingContacts_(html, item, true),
      );
      if (contacts.length) return contacts;
    } catch {
      continue;
    }
  }
  return [];
}

function findRecruiter_(item, messages, label, me, report = () => {}) {
  if (!item.company || !item.role) return "";
  let known = null;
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
    const body = jobMailText_(msg) || msg.snippet || "";
    const text = [subject, body].join(" ");
    if (sameThread)
      known = known || knownCareers_(item.company, from + " " + text);
    const lower = text.toLowerCase();
    if (
      !sameThread &&
      (!lower.includes(item.company.toLowerCase()) ||
        !matchesOpening_(text, item) ||
        /job alert|recommended jobs|unfortunately|not selected|other candidates|position (?:closed|filled)/i.test(
          text,
        ))
    )
      return;
    for (const m of (from + " " + text).matchAll(
      /(?:@|https:\/\/)([a-z0-9.-]+)/gi,
    )) {
      const domain = employerDomain_(item.company, m[1].replace(/\.$/, ""));
      if (domain) domains.add(domain);
    }
    const email = followUpAddress_(from).toLowerCase();
    const reply = header(msg, "reply-to");
    const inbox = followUpAddress_(reply || from).toLowerCase();
    if (
      recruitingInbox_(inbox) &&
      employerDomain_(item.company, inbox.split("@")[1]) &&
      !/accommodat|accessibility|technical support|do not reply|unmonitored|no replies|unsubscribe|fraud/i.test(
        text,
      )
    )
      contacts.add(inbox);
    if (
      email &&
      (!reply || followUpAddress_(reply).toLowerCase() === email) &&
      individualRecruiter_(email) &&
      employerDomain_(item.company, email.split("@")[1]) &&
      matchesOpening_(text, item) &&
      (/\b(?:recruiter|talent acquisition partner)\b/i.test(from) ||
        /\b(?:I am|I'm|I’m) (?:your |the |a )?(?:recruiter|talent acquisition partner)\b/i.test(
          text,
        ))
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
      fields:
        "threadId,internalDate,labelIds,snippet,payload(headers,mimeType,filename,body/data,parts)",
    });
    if (
      msg.threadId !== item.thread &&
      Number(msg.internalDate) >
        Number(messages[messages.length - 1].internalDate)
    )
      return "";
    if (!(msg.labelIds || []).includes(label)) continue;
    const position = (jobMailText_(msg) || msg.snippet || "").match(
      /\bposition:\s*\*?\s*([^.,;]{1,120}?)(?=\s+thank you|[.,;]|$)/i,
    );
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
  const preferred = preferredContacts_(contacts);
  if (preferred.length === 1) {
    report(
      recruitingInbox_(preferred[0])
        ? "employer recruiting inbox from Jobs mail"
        : "role recruiter from Jobs mail",
    );
    return preferred[0];
  }
  if (contacts.size > 1) {
    report("Multiple possible contacts");
    return "";
  }
  if (known) domains.add(known.domain);
  if (
    item.job_url &&
    /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)+(?:\/|$)/i.test(
      item.job_url,
    ) &&
    !/^https:\/\/(?:\d{1,3}\.){3}\d{1,3}(?:\/|$)/i.test(item.job_url) &&
    !/^https:\/\/(?:localhost|.*\.local)(?:\/|$)/i.test(item.job_url)
  ) {
    const hostMatch = item.job_url.match(/^https:\/\/([^/?#]+)/i);
    const host = hostMatch ? hostMatch[1].toLowerCase() : "";
    const directDomain = employerDomain_(item.company, host);
    if (directDomain) domains.add(directDomain);
    try {
      const postingResp = UrlFetchApp.fetch(item.job_url, {
        followRedirects: false,
        muteHttpExceptions: true,
      });
      if (postingResp.getResponseCode() === 200) {
        const html = postingResp.getContentText().slice(0, 500000);
        const postingContacts = preferredContacts_(
          recruitingContacts_(html, item, true),
        );
        if (postingContacts.length === 1) {
          report("recruiting contact on job posting");
          return postingContacts[0];
        }
      }
    } catch {
      /* Continue to careers page lookup. */
    }
  }
  if (domains.size !== 1) {
    report("No unique employer website identified from Jobs mail");
    return "";
  }
  const domain = [...domains][0];
  const publicContacts = careersContacts_(domain, item, known);
  report(
    publicContacts.length === 1
      ? recruitingInbox_(publicContacts[0])
        ? "recruiting inbox on careers page"
        : "role recruiter on careers page"
      : "No recruiter linked to this opening on " + domain,
  );
  return publicContacts.length === 1 ? publicContacts[0] : "";
}
