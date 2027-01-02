// Homebase Jobs. Set HOMEBASE_USER_ID below to your Homebase user UUID (visible
// in Career -> Gmail), run setupJobs once, then paste the pairing code into Career.
var HOMEBASE_USER_ID = "REPLACE_WITH_YOUR_HOMEBASE_USER_ID";

function setupJobs() {
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      HOMEBASE_USER_ID,
    )
  ) {
    throw Error(
      "Set HOMEBASE_USER_ID at the top of Code.gs to your own Homebase user UUID before running setupJobs.",
    );
  }
  jobsLabel();
  const props = PropertiesService.getUserProperties();
  if (!props.getProperty("key"))
    props.setProperty(
      "key",
      HOMEBASE_USER_ID.toLowerCase() +
        ":" +
        Utilities.getUuid() +
        Utilities.getUuid(),
    );
  const hash = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    props.getProperty("key"),
  );
  console.log(
    "Homebase pairing code: " +
      hash.map((b) => (b & 255).toString(16).padStart(2, "0")).join(""),
  );
  if (
    !ScriptApp.getProjectTriggers().some(
      (t) => t.getHandlerFunction() === "syncJobs",
    )
  )
    ScriptApp.newTrigger("syncJobs").timeBased().everyMinutes(15).create();
}

function jobsLabel() {
  const label = Gmail.Users.Labels.list("me").labels.find(
    (l) => l.name === "Jobs",
  );
  if (!label) throw Error("The Gmail label Jobs was not found.");
  return label.id;
}

function stopJobs() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "syncJobs")
    .forEach((t) => ScriptApp.deleteTrigger(t));
  PropertiesService.getUserProperties().deleteProperty("key");
}

function syncJobs() {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(500)) return;
  try {
    const props = PropertiesService.getUserProperties();
    const key = props.getProperty("key");
    if (!key) return;
    function push(events) {
      const response = UrlFetchApp.fetch(
        "https://tools.ethanbonsall.com/api/career/jobs",
        {
          method: "post",
          contentType: "application/json",
          payload: JSON.stringify({ key, events }),
          followRedirects: false,
          muteHttpExceptions: true,
        },
      );
      if (response.getResponseCode() === 403) return false;
      if (response.getResponseCode() !== 200)
        throw Error(
          "Homebase unavailable. Retrying on the next scheduled run.",
        );
      return true;
    }
    // Disconnected accounts stop here, before any mailbox reads.
    if (!push(null)) return;
    const label = jobsLabel();
    const saved = props.getProperties();
    if (Gmail.Users.Messages.modify) {
      autoLabelJobs(label, saved, props);
    }
    let token,
      unseen = [];
    do {
      const opts = {
        labelIds: [label],
        maxResults: 500,
        fields: "messages/id,nextPageToken",
      };
      if (token) opts.pageToken = token;
      const result = Gmail.Users.Messages.list("me", opts);
      unseen = unseen.concat(
        (result.messages || []).filter((m) => !saved["seen_" + m.id]),
      );
      token = result.nextPageToken;
    } while (token);
    const batch = unseen.reverse().slice(0, 200);
    let events = [], done = {}, pauses = 0;
    function flush() {
      events.sort((a, b) => a.at.localeCompare(b.at));
      if (!push(events)) return false;
      if (Object.keys(done).length) props.setProperties(done);
      events = [];
      done = {};
      return true;
    }
    for (const m of batch) {
      if (Object.keys(done).length >= 30 && !flush()) return;
      let msg;
      while (!msg) {
        try {
          msg = Gmail.Users.Messages.get("me", m.id, {
            format: "full",
            fields: "id,threadId,labelIds,internalDate,snippet,payload/headers",
          });
        } catch (error) {
          if (!/quota exceeded|rate limit/i.test(String(error))) throw error;
          if (!flush() || ++pauses > 3) return;
          Utilities.sleep(61000);
          if (!push(null)) return;
        }
      }
      done["seen_" + m.id] = "1";
      if (
        !msg.labelIds.includes(label) ||
        msg.labelIds.some((l) => ["SENT", "DRAFT", "SPAM", "TRASH"].includes(l))
      )
        continue;
      const header = (name) =>
        (msg.payload.headers.find((h) => h.name.toLowerCase() === name) || {})
          .value || "";
      const result = classifyJob(
        header("subject"),
        msg.snippet || "",
        header("from"),
      );
      if (result)
        events.push({
          ...result,
          id: msg.id,
          thread: msg.threadId,
          at: new Date(Number(msg.internalDate)).toISOString(),
        });
    }
    flush();
  } finally {
    lock.releaseLock();
  }
}

function shouldLabelAsJob(subject, snippet, from) {
  const sender = String(from || "");
  if (/noreply@swelist\.com/i.test(sender)) return false;
  const title = String(subject || "")
    .replace(/\s+/g, " ")
    .trim();
  const body = String(snippet || "")
    .replace(/\s+/g, " ")
    .trim();
  const text = title + " " + body;
  if (
    /job alert|jobs? (?:you may|recommended)|new jobs? for|daily digest|weekly digest|newsletter|talent community|finish your application|complete your application|started your (?:job )?application|verify your email|thought of you for|update your profile|order confirmation|receipt for|your statement|password reset|security alert|two-factor|verification code/i.test(
      text,
    )
  )
    return false;
  const classified = classifyJob(title, body, sender);
  if (classified && classified.stage) return true;
  const atsSender =
    /@(?:[a-z0-9-]+\.)?(?:greenhouse\.io|greenhouse-mail\.io|lever\.co|myworkday\.com|ashbyhq\.com|icims\.com|smartrecruiters\.com|taleo\.net|jobvite\.com|rippling\.com|bamboohr\.com|workable\.com|breezy\.hr|recruitee\.com|jazz\.co|applytojob\.com|hackerrank\.com|codesignal\.com|codility\.com|karat\.com|hirevue\.com|goodtime\.io|gem\.com|linkedin\.com)\b/i.test(
      sender,
    );
  if (
    atsSender &&
    /\b(?:application|applying|interview|assessment|coding challenge|offer|candidate|recruiter|recruiting|position|role|hiring|next steps)\b/i.test(
      text,
    )
  )
    return true;
  return false;
}

function autoLabelJobs(label, saved, props) {
  const result = Gmail.Users.Messages.list("me", {
    q: "in:inbox -label:Jobs -in:spam -in:trash -in:sent newer_than:1d",
    maxResults: 100,
    fields: "messages/id",
  });
  const candidates = (result.messages || [])
    .filter((m) => !saved["seen_" + m.id] && !saved["chk_" + m.id])
    .slice(0, 50);
  const checked = {};
  for (const m of candidates) {
    let msg;
    try {
      msg = Gmail.Users.Messages.get("me", m.id, {
        format: "full",
        fields: "id,labelIds,snippet,payload/headers",
      });
    } catch (error) {
      if (/quota exceeded|rate limit/i.test(String(error))) break;
      throw error;
    }
    checked["chk_" + m.id] = "1";
    saved["chk_" + m.id] = "1";
    const labels = msg.labelIds || [];
    if (
      labels.includes(label) ||
      labels.some((l) => ["SENT", "DRAFT", "SPAM", "TRASH"].includes(l))
    )
      continue;
    const header = (name) =>
      ((msg.payload && msg.payload.headers) || []).find(
        (h) => h.name.toLowerCase() === name,
      )?.value || "";
    if (shouldLabelAsJob(header("subject"), msg.snippet || "", header("from"))) {
      try {
        Gmail.Users.Messages.modify({ addLabelIds: [label] }, "me", m.id);
      } catch (error) {
        if (/permissions are not sufficient|insufficient.*scope/i.test(String(error))) {
          delete checked["chk_" + m.id];
          delete saved["chk_" + m.id];
          console.log(
            "Add gmail.modify to appsscript.json and re-run setupJobs to enable auto-labeling.",
          );
          break;
        }
        throw error;
      }
    }
  }
  if (Object.keys(checked).length) props.setProperties(checked);
}

function classifyJob(subject, snippet, from) {
  const clean = (s) =>
    s
      .replace(/&amp;/gi, "&")
      .replace(/&#39;|&apos;|’/gi, "'")
      .replace(/&quot;/gi, '"')
      .replace(/\s+/g, " ")
      .trim();
  const title = clean(subject).replace(/^(?:re|fw|fwd):\s*/i, "");
  const body = clean(snippet);
  const text = title + " " + body;
  if (
    /job alert|jobs? (?:you may|recommended)|finish your application|complete your application|started your (?:job )?application|verify your email|thought of you for|update your profile|new jobs? for|talent community newsletter/i.test(
      title,
    )
  )
    return null;
  let stage = null;
  if (
    /not (?:be )?(?:moving|proceeding|going) (?:forward|ahead)|not (?:been )?selected|decided (?:to (?:move forward|proceed) with other|not to)|will not be (?:pursuing|considering)|regret to inform|no longer (?:be )?(?:considered|under consideration)|unsuccessful application/i.test(
      text,
    )
  )
    stage = "Rejected";
  else if (
    /offer letter|pleased to (?:extend|offer you)|job offer|employment offer/i.test(
      text,
    )
  )
    stage = "Offer";
  else if (
    /interview (?:invitation|request|confirmation|scheduling|details)|(?:schedule|invite you (?:to|for)|confirm|arrange).{0,35}interview|round interview|virtual interview/i.test(
      title,
    ) ||
    /we(?:'d| would) like to (?:invite|schedule).{0,45}interview/i.test(body)
  )
    stage = "Interview";
  else if (
    /assessment (?:invitation|link|reminder)|online assessment|coding (?:test|challenge)|hackerrank invitation|complete (?:an? |the |your )?assessment/i.test(
      title,
    ) ||
    /please complete.{0,25}assessment/i.test(body)
  )
    stage = "Assessment";
  else if (
    /thank(?:s| you) for (?:applying|your application)|application (?:received|confirmation|is in|submitted)|(?:received|submitted).{0,32}application|application (?:has been|was) (?:received|submitted)/i.test(
      text,
    )
  )
    stage = "Applied";
  if (
    /position (?:closed|cancellation)|requisition (?:closed|cancelled)|withdraw|application incomplete/i.test(
      title,
    )
  )
    stage = null;
  const rolePattern =
    /\b(?:software|data|product|business|research|systems?|machine learning|cloud|technology|cyber|developer|engineer|analyst|scientist|consultant|associate|intern|technical|engineering|quantitative|it)\b/i;
  const trim = (s) => (s || "").replace(/^[\s:–—-]+|[\s!.:–—-]+$/g, "").trim();
  let role = "",
    company = "";
  const pair = body.match(
    /(?:applying for|application for|interest in|applied for|applying to) (?:the )?([^.!?]{3,110}?) (?:position |role )?(?:at|with) ([^!?,|;]{2,64}?)(?:[!.?,;]|$)/i,
  );
  const header = title.match(
    /(?:application for|applying for) (?:the )?(.+?) (?:at|with) (.+)$/i,
  );
  if (header || pair) {
    const match = header || pair;
    role = trim(match[1]);
    company = trim(match[2]);
  }
  const employer = title.match(
    /(?:applying (?:to|at)|your application (?:to|at)|your interest in) (.+)$/i,
  );
  const prefix = title.match(
    /^(.{2,48}?) (?:job )?application (?:received|confirmation|status|is in)/i,
  );
  if (!company && employer) {
    const parts = employer[1].split(/\s+[-–—|]\s+/);
    if (parts.length > 1 && !rolePattern.test(parts[0]))
      role = trim(parts.slice(1).join(" - "));
    company = trim(parts[0]);
  }
  if (!company && prefix) company = trim(prefix[1]);
  const sender = trim(
    from
      .split("<")[0]
      .replace(/"/g, "")
      .replace(/\s+(?:recruiting|careers|talent acquisition)( team)?$/i, ""),
  );
  if (
    !company &&
    sender &&
    !/@|no.?reply|greenhouse|workday|linkedin|lever|notifications|team|recruit|talent|assessment|human resources|early careers/i.test(
      sender,
    )
  )
    company = sender;
  if (!role) {
    const hit = body.match(
      /(?:application for|applying for|applied for|interest in) (?:the )?([^!.?;]{3,110}?)(?: (?:position|role)\b|[.!?;])/i,
    );
    if (hit) role = trim(hit[1]);
  }
  role = role
    .replace(/^(?:our |position of |role of )/i, "")
    .replace(/ job was submitted successfully$/i, "");
  if (
    !rolePattern.test(role) ||
    /@|https?:|your | our |thank you|received |\bwe\b/i.test(role)
  )
    role = "";
  if (
    company.length > 70 ||
    /@|https?:|\byour\b|\bthank|\bapplication\b|\bwe\b|\bposition\b/i.test(
      company,
    )
  )
    company = "";
  if (
    !stage &&
    !/application|applying|assessment|interview|offer|requisition|interest|candidate|opportunity|position/i.test(
      text,
    )
  )
    return null;
  return {
    stage,
    company: company.slice(0, 180),
    role: role.slice(0, 180),
    subject: title.slice(0, 200),
    clear: Boolean(
      stage &&
        role &&
        company &&
        (header || pair || employer || prefix) &&
        !rolePattern.test(company),
    ),
  };
}
