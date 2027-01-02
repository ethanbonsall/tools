export function matchPage(labels, fields, work, scoped = new Set(), targetCompany = "") {
  const normalize = (s) =>
    s
      .toLowerCase()
      .replace(/[✱*?:.,_/\-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const aliases = {
    "personal email address": "email",
    "e mail address": "email",
    "legal first name": "first name",
    "legal last name": "last name",
    "preferred first name": "preferred name",
    "primary phone": "phone",
    "primary phone number": "phone",
    "cell phone number": "phone",
    "enter phone number": "phone",
    "country region": "country",
    "state province": "state",
    "address 1": "street address",
    "address line 1": "street address",
    "street address line 1": "street address",
    "home address line 1": "street address",
    "residential street address": "street address",
    "zip code": "postal code",
    "zip postal code": "postal code",
    "desired salary": "desired annual base salary (usd)",
    "desired annual salary": "desired annual base salary (usd)",
    "salary expectation": "desired annual base salary (usd)",
    "salary expectations": "desired annual base salary (usd)",
    "earliest start date": "earliest available start date",
    "when can you start": "earliest available start date",
    "when are you available to start": "earliest available start date",
    "contact number": "phone",
    "current employer name": "current company",
    "company name": "current company",
    "employer name": "current company",
    employer: "current company",
    "current title": "current job title",
    "position title": "current job title",
    "job title": "current job title",
    "description duties and responsibilities": "current job description",
    "duties and responsibilities": "current job description",
    "job duties": "current job description",
    "job description": "current job description",
    responsibilities: "current job description",
    college: "school",
    "university name": "school",
    "school or university": "school",
    "level of education degree": "degree",
    "overall result (gpa)": "gpa",
    "school or institution": "school",
    institution: "school",
    "institution name": "school",
    "major discipline": "discipline",
    "discipline major": "discipline",
    "major or discipline": "discipline",
    "field of study major": "discipline",
    "academic major": "discipline",
    "area of study": "discipline",
    "please indicate your cumulative gpa": "gpa",
    "ethnic origin": "are you hispanic latino",
    "are you a protected veteran": "are you a protected veteran",

    "cumulative gpa": "gpa",
    "graduation year": "end date year",
    "graduation month": "end date month",
    "expected graduation date": "graduation date",
    "portfolio link": "portfolio",
    "portfolio website": "portfolio",
    "hispanic latino": "are you hispanic latino",
    "hispanic or latino": "are you hispanic latino",
    "are you hispanic or latino": "are you hispanic latino",
    "are you hispanic latino": "are you hispanic latino",
    "please identify your gender": "gender",
    "please select your ethnicity": "race",
    "please indicate if you belong to any of the below veteran types": "veteran status",
    "please select your gender": "gender",
    "please identify your veteran status": "veteran status",
    "please identify your disability status": "disability status",
    "do you have a disability": "disability status",
    "disability": "disability status",
    firstname: "first name",
    "given name": "first name",
    lastname: "last name",
    surname: "last name",
    "family name": "last name",
    "email address": "email",
    "confirm email": "email",
    "verify email": "email",
    "confirm email address": "email",
    "verify email address": "email",
    "re enter email address": "email",
    "email confirmation": "email",
    "phone device type": "phone type",
    "phone number": "phone",
    "cell phone": "phone",
    "gender género": "gender",
    "race ethnicity raza etnicidad": "race",
    "mobile phone": "phone",
    "mobile number": "phone",
    "website link": "website",
    "website url": "website",
    "personal website": "website",
    "personal website link": "website",
    "personal website url": "website",
    "please identify your race": "race",
    "please select your race": "race",
    "please select your race ethnicity": "race",
    "race ethnicity": "race",
    "identify your race": "race",
    "please select your veteran status": "veteran status",
    "identify your veteran status": "veteran status",
    "portfolio url": "portfolio",
    university: "school",
    "school name": "school",
    "field of study": "discipline",
    major: "discipline",
    "college or university": "school",
    "current employer": "current company",
    location: "current location",
  };
  const key = (label) => {
    const n = normalize(label)
      .replace(/\s*\((?:required|optional)\)$/, "")
      .trim();
    const plain = n
      .replace(
        /^(?:please )?(?:enter|provide|share|paste) (?:a link to )?(?:your )?/,
        "",
      )
      .replace(/^(?:what is your|your) /, "");
    if (/^(?:linked ?in|github)(?: profile)?(?: url| link)?$/.test(plain))
      return plain.startsWith("linked") ? "linkedin" : "github";
    if (
      /^(?:if you believe you belong to any of the protect(?:ed)? veteran status|please select your veteran|veteran status)\b/.test(
        plain,
      )
    )
      return "veteran status";
    return Object.hasOwn(aliases, plain) ? aliases[plain] : plain;
  };
  const exact = new Map(fields.map(([q, a]) => [normalize(q), a]));
  const bank = new Map(fields.map(([q, a]) => [key(q), a]));
  const no = (question) =>
    bank.get(key(question))?.trim().toLowerCase() === "no";
  const noSponsorship =
    (no(
      "Do you currently, or will you in the future, require sponsorship for employment authorization?",
    ) ||
      (no("Do you need employer sponsorship now?") &&
        no("Will you need employer sponsorship in the future?"))) &&
    !fields.some(
      ([q, a]) =>
        /\b(?:require|need|seek)\b.*\bsponsorship\b/i.test(q) &&
        a?.trim().toLowerCase() === "yes",
    );
  const authorized =
    bank.get("are you authorized to work in the united states") ||
    bank.get("are you legally authorized to work in the united states");
  function eligibility(q) {
    const text = q
      .replace(/unites states/g, "united states")
      .replace(/employment visa status/g, "employment visa")
      .replace(/\(e g [^)]*\)/g, "")
      .replace(/\bu s(?: a)?\b|\busa?\b/g, "united states");
    if (
      noSponsorship &&
      /^will you (?:now or in the future )?require .{1,90} to file a petition or application for employment based visa status on your behalf(?: to begin or continue employment with our company)?$/.test(
        text,
      )
    )
      return "No";
    const unrestricted = bank.get(
      "do you have the unrestricted right to work in the united states",
    );
    if (
      /\b(citizen\w*|resident|clearance|export|student|canada|canadian|uk|europe|australia|status|which|explain|describe|specify|not|unable|if)\b/.test(
        text,
      )
    )
      return "";
    const work =
      /^(?:are you|will you be|can you|do you (?:currently )?have)\b.*\b(?:authorized|authorised|authorization|authorisation|eligible|right|able|permitted|legally)\b.*\b(?:work|employment)\b/.test(
        text,
      );
    const without = /\bwithout\b.*\bsponsor\w*/.test(text);
    if (work && /\bunited states\b/.test(text)) {
      if (/\bunrestricted\b/.test(text))
        return ((!without || noSponsorship) && unrestricted) || "";
      if (without) return authorized === "Yes" && noSponsorship ? "Yes" : "";
      if (!/\b(?:and|or|sponsor\w*|visa)\b/.test(text)) return authorized;
    }
    if (
      noSponsorship &&
      !without &&
      /^(?:do|would|will|are)\s+you\b/.test(text) &&
      /\b(?:require|need|requiring|seeking|requirement for)\b.*\bsponsor(?:ship)?\b/.test(
        text,
      ) &&
      !/\b(?:relocat\w*|travel|financial|accommodations?|authorized|eligible)\b/.test(
        text,
      ) &&
      (!/\b(?:in|for) (?:the )?[a-z]+$/.test(text) ||
        /\bunited states\b|in (?:the )?future$|for (?:employment|work|sponsorship|authorization)$/.test(
          text,
        ))
    )
      return "No";
    const relocatePref = bank.get("are you willing to relocate within the us");
    const onsitePref = bank.get("open to on site work");
    if (
      relocatePref &&
      /\bwilling to relocate\b|\bopen to relocat\w*\b/.test(text) &&
      !/\brelativ\w*|visa|sponsor\w*/.test(text) &&
      (!/\b(?:on site|in person)\b/.test(text) || onsitePref !== "No")
    ) {
      if (relocatePref === "Yes" || relocatePref === "No") return relocatePref;
    }
    return "";
  }
  const cleanEmployer = (name) =>
    normalize(name || "")
      .replace(/\b(?:inc|incorporated|llc|llp|ltd|limited|corp|corporation|company|companies|co|plc|group|holdings|family of companies|subsidiaries|affiliates|and its|or its|the|of ohio)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const realCompanies = (work || [])
    .map((e) => cleanEmployer(e?.company))
    .filter((c) => c.length >= 2);
  function priorEmployer(rawLabel) {
    if (!realCompanies.length) return "";
    const text = normalize(rawLabel)
      .replace(/\s*\((?:required|optional)\)$/, "")
      .trim();
    if (/\b(?:relativ\w*|family member|spouse|partner|friend|referr\w*|government|federal|remote|startup|team|client|customer|nonprofit)\b/.test(text))
      return "";
    let asked = "";
    const m1 = text.match(
      /\b(?:have you ever|ever|previously|formerly)\s+(?:worked|been employed|been hired|served|interned)(?:\s+before)?\s+(?:at|for|by)\s+([a-z0-9 &'.-]+?)(?:\s+(?:or its|as an|as a|in any|within|before|previously|in the)|\?|$)/,
    );
    const m2 = text.match(
      /\b(?:are you a )?(?:current or )?former (?:employee|worker|intern|contractor) (?:of|at)\s+([a-z0-9 &'.-]+?)(?:\s+(?:or its|in any)|\?|$)/,
    );
    const m3 = text.match(
      /\bhave you ever been issued (?:a|an)\s+([a-z0-9 &'.-]+?)\s+(?:employee id|email address|badge|id)\b/,
    );
    asked = (m1?.[1] || m2?.[1] || m3?.[1] || "").trim();
    if (!asked) return "";
    if (/^(?:our|this|the|a)\s*(?:company|organization|firm|employer)?$|^us$/.test(asked)) {
      asked = targetCompany || "";
    }
    const target = cleanEmployer(asked);
    if (target.length < 2) return "";
    const matched = realCompanies.some((c) => {
      if (c === target) return true;
      const cWords = new Set(c.split(" "));
      const tWords = target.split(" ").filter((w) => w.length >= 3);
      if (tWords.length && tWords.every((w) => cWords.has(w))) return true;
      if (c.length >= 4 && target.length >= 4 && (c.includes(target) || target.includes(c)))
        return true;
      return false;
    });
    return matched ? "Yes" : "No";
  }
  const noDependency = no("Do you rely on someone else for your visa?");
  const history = work ?? [
    {
      company: bank.get("current company"),
      role: bank.get("current job title"),
      city: bank.get("current job city"),
      state: bank.get("current job state"),
      start: bank.get("current job start date"),
      end: bank.get("current job end date"),
      description: bank.get("current job description"),
    },
  ];
  const columns = new Map(
    Object.entries({
      "current company": "company",
      "current job title": "role",
      "current job description": "description",
      "company phone": "phone",
      "employer phone": "phone",
      address: "address",
      "street address": "address",
      "company address": "address",
      city: "city",
      state: "state",
      "start date": "start",
      "end date": "end",
      "supervisor's name": "supervisor",
      "supervisor’s name": "supervisor",
      "supervisor name": "supervisor",
      "reason for leaving": "reason",
    }),
  );
  function datePart(date, part, field) {
    const months =
      "January February March April May June July August September October November December".split(
        " ",
      );
    const match = date
      ?.trim()
      .replace(/^(\w+)\s+\d{1,2},?\s+/, "$1 ")
      .match(
        /^(?:([a-z]+)\.?\s+|([01]?\d)\/)?((?:19|20)\d\d)(?:-(\d\d)(?:-\d\d)?)?$/i,
      );
    if (!match) return "";
    if (part === "year") return match[3];
    const month = match[1]
      ? months.findIndex(
          (m) =>
            m.toLowerCase().startsWith(match[1].toLowerCase()) &&
            match[1].length >= 3,
        ) + 1
      : Number(match[2] || match[4]);
    if (!months[month - 1]) return "";
    if (field.spin) return String(month).padStart(2, "0");
    return (
      field.choices?.find(
        (c) =>
          Number(c) === month ||
          c.toLowerCase() === months[month - 1].slice(0, 3).toLowerCase(),
      ) || months[month - 1]
    );
  }
  const available = new Set(history);
  const links = [
    ["LinkedIn", bank.get("linkedin")],
    ["Website", bank.get("website") || bank.get("portfolio")],
    ["GitHub", bank.get("github")],
  ].filter(([, v]) => /^https?:\/\//i.test(v || ""));
  let group;
  let employer;
  let inWork = false;
  const eduStart = labels.findIndex((item) =>
    /^(school|discipline|degree|graduation date)$/.test(key(item.label)),
  );
  return labels.flatMap(({ index, label }, pos) => {
    let q = key(label);
    if (/\b(?:gender|sex)\b/.test(q) && !/orientation|identity and|at birth|assigned|legal sex|sexual/.test(q) && /^(?:(?:please )?(?:select|indicate|identify|specify|choose) )?(?:your )?(?:gender|sex)(?: identity)?$/.test(q)) q="gender";
    if (/^(?:(?:please )?(?:select|indicate|identify|specify|choose) )?(?:your )?(?:race|ethnicity|race ethnicity|racial ethnic background)$/.test(q)) q="race";
    if (/\bveteran (status|types)\b/.test(q) && !/protected|disabled|which|when/.test(q)) q="veteran status";
    if (/\bdisabilit(?:y|ies)\b/.test(q) && /^(?:(?:please )?(?:select|indicate|identify|specify|choose) )?(?:your )?disabilit(?:y|ies)(?: status)?$|^do you have a disability/.test(q)) q="disability status";
    if (
      !q ||
      /signature|consent|certif|attest|authoriz(e|ation) (us|to contact)|i agree|acknowledge|privacy|password|security number|verification code|captcha|date of birth|bank account|credit card/.test(
        q,
      )
    )
      return [];
    let value =
      exact.get(normalize(label)) ||
      bank.get(q) ||
      eligibility(q) ||
      priorEmployer(label) ||
      (q === "are you a protected veteran" &&
        /^(?:(?:no )?i am not a (?:protected )?veteran|no|non veteran|not a (?:protected )?veteran)$/i.test(
          normalize(bank.get("veteran status") || ""),
        ) &&
        "No") ||
      (q === "preferred name" && bank.get("first name")) ||
      (q === "website" && bank.get("portfolio")) ||
      (q === "portfolio" && bank.get("website"));
    const field = labels[pos];
    if (
      field.usPosting &&
      /^are you legally authorized to work in any of the posted locations? for this requisition$/.test(
        q,
      )
    )
      value ||= authorized;
    if (
      field.usPosting &&
      noSponsorship &&
      /^will you now or in the future require sponsorship for an employment visa for any of the posted locations?(?: \(for example if you are on a temporary visa\))?$/.test(
        q,
      )
    )
      value ||= "No";
    if (field.skillPicker) {
      const used = new Set(field.usedSkills.map(normalize));
      value =
        (bank.get("skills") || "")
          .split(",")
          .map((x) => x.trim())
          .find(
            (x) =>
              x &&
              !used.has(normalize(x)) &&
              x.length <= 60 &&
              !/dean.s list|award|honor|\d{4}|scholarship/i.test(x),
          ) || "";
    }
    if (field.linkSlot != null)
      value = links[field.linkSlot]?.[field.linkKind === "title" ? 0 : 1] || "";
    const section = labels[pos].employmentGroup;
    if (section != null && section !== group) {
      group = section;
      const existing = labels[pos].existingEmployer;
      const matches = existing
        ? [...available].filter(
            (e) => e.company && normalize(e.company) === normalize(existing),
          )
        : [];
      employer = existing
        ? matches.length === 1
          ? matches[0]
          : undefined
        : available.values().next().value;
      available.delete(employer);
      inWork = true;
    } else if (
      section == null &&
      q === "current company" &&
      !/\bcurrent\b/i.test(label)
    ) {
      employer = available.values().next().value;
      available.delete(employer);
      inWork = true;
    } else if (
      /^(school|discipline|degree|graduation date|first name|full name|email|home address|country of residence|linkedin|website)$/.test(
        q,
      )
    ) {
      inWork = false;
    }
    const part = q.match(/^(from|to) (month|year)$/);
    if (
      inWork &&
      section &&
      (part ||
        [
          "company",
          "company organization",
          "current location",
          "description",
          "role description",
        ].includes(q))
    ) {
      scoped.add(index);
      value = part
        ? datePart(
            part[1] === "from" ? employer?.start : employer?.end,
            part[2],
            labels[pos],
          )
        : q === "current location"
          ? [employer?.city, employer?.state].filter(Boolean).join(", ")
          : q.includes("description")
            ? employer?.description
            : employer?.company;
    } else if (inWork && columns.has(q)) {
      scoped.add(index);
      value = employer?.[columns.get(q)] || "";
    } else if (!value && q === "end date" && eduStart >= 0 && pos > eduStart) {
      value = bank.get("graduation date") || "";
    }
    if (
      !value &&
      eduStart >= 0 &&
      pos > eduStart &&
      /^to (month|year)$/.test(q)
    ) {
      value = datePart(
        bank.get("graduation date"),
        q.split(" ")[1],
        labels[pos],
      );
    }
    if (labels[pos].type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value || ""))
      value = "";
    if (
      !value &&
      noSponsorship &&
      /\bif\b/.test(q) &&
      /\bsponsorship\b/.test(q) &&
      (!/\b(visa|rely|dependent)\b/.test(q) ||
        (noDependency && /\brely on someone else\b/.test(q))) &&
      /\b(explain|describe|details?|specify|elaborate)\b/.test(q)
    ) {
      value =
        "N/A - I do not require sponsorship for employment now or in the future." +
        (/rely on someone else/.test(q)
          ? " I do not rely on someone else for my visa."
          : "");
    }
    return value ? [{ index, label, value }] : [];
  });
}

// Chrome serializes the function into the isolated world. Scan and write use
// the same selectors so a changed step cannot inherit an earlier approval.
export async function applicationPage(request = null) {
  const url = location.href;
  const amazon =
    location.hostname === "atoz.amazon.work" &&
    /\/jobs\/applications\/\d+\/apply\/?$/.test(location.pathname);
  const clean = (value) =>
    (value || "")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/[’‘]/g, "'")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const workday = /(^|\.)(?:myworkdayjobs|myworkdaysite)\.com$/i.test(
    location.hostname,
  );
  const jobHeading =
    workday && document.querySelector('[data-automation-id="jobTitleHeading"]');
  const heading =
    (jobHeading && document.querySelector("h3")?.innerText?.trim()) ||
    document.querySelector("h1")?.innerText?.trim() ||
    "";
  const lever = location.hostname === "jobs.lever.co";
  const greenhouse = /^(job-)?boards\.greenhouse\.io$/.test(location.hostname);
  const ripplingHost = location.hostname === "ats.rippling.com";
  const prism = location.hostname.endsWith(".prismhr-hire.com");
  const slugCompany =
    lever || greenhouse || ripplingHost
      ? (location.pathname.split("/")[1] || "")
          .replace(/[-_]+/g, " ")
          .replace(/^(?:careers|jobs)\s+at\s+/i, "")
          .replace(/\s+(?:careers|jobs)$/i, "")
          .trim()
      : prism
        ? heading
        : "";
  const company = /^(jobs?|apply|careers?)$/i.test(slugCompany)
    ? ""
    : slugCompany;
  const rawRole =
    jobHeading?.innerText ||
    (prism
      ? document.querySelector(".job-title-container h2")?.innerText
      : lever
        ? document.querySelector(".posting-headline h2")?.innerText
        : amazon
          ? document.querySelector('a[href*="/jobs/job/"]')?.innerText
          : heading) ||
    document.title;
  const role = rawRole
    .replace(/^(?:application|apply(?:ing)?(?:\s+for|\s+to)?)\s*[:–—-]\s*/i, "")
    .trim();
  const isPlaceholderLabel = (s) =>
    /^(?:select|choose|please select|search|textbox|type your response|enter|enter (?:your )?(?:answer|response|text)|your answer|answer|response|select (?:one|an option)|choose (?:one|an option)|required|optional|open menu|type here|select a value|search options|select option)[.…]*$/i.test(
      (s || "").trim(),
    );
  const meaningful = (value) => {
    const text = (value || "")
      .replace(/\s+/g, " ")
      .replace(/\s*\*+$/, "")
      .replace(/\s*\((?:required|optional)\)\s*$/i, "")
      .trim();
    return !text ||
      text.length > 500 ||
      isPlaceholderLabel(text) ||
      /^(?:field|question|input|react-select|answer)[-_\d:]+(?:input)?$/i.test(
        text,
      )
      ? ""
      : text;
  };
  const asText = (node) => meaningful(node?.innerText || node?.textContent);
  const questionTextOf = (el) => {
    const prism = el.closest?.(".form-input-container")?.previousElementSibling;
    if (
      prism &&
      !prism.querySelector?.("input,select,textarea") &&
      asText(prism)
    )
      return asText(prism);
    const fieldWrap = el.closest?.('[data-testid="field"]');
    const formFieldLabel = asText(
      el
        .closest?.('[data-automation-id^="formField-"]')
        ?.querySelector?.("label"),
    );
    const heading =
      fieldWrap?.parentElement?.querySelector?.(".marginBottom--4 p");
    const specific =
      formFieldLabel ||
      asText(fieldWrap?.previousElementSibling) ||
      (!fieldWrap?.contains?.(heading) && asText(heading));
    if (specific) return specific;
    // Stay inside a single field. Never use the entire form or an options list.
    let child = el;
    for (let depth = 0; depth < 5 && child?.parentElement; depth++) {
      const parent = child.parentElement;
      const prev = child.previousElementSibling;
      const hasControl = (n) =>
        n?.querySelector?.(
          "input,textarea,select,[role=listbox],[role=option]",
        );
      if (
        prev &&
        !hasControl(prev) &&
        !prev.matches?.(
          "input,textarea,select,[role=option],[role=listbox],[role=alert],button,[hidden]",
        )
      ) {
        const text = asText(prev);
        if (
          text &&
          (prev.matches?.(
            "label,legend,h2,h3,h4,p,[class*=label],[class*=question],[data-testid*=label]",
          ) ||
            /\?$/.test(text) ||
            /\*\s*$/.test(prev.innerText || ""))
        )
          return text;
      }
      if (parent.matches?.("form,body,main,[role=listbox]")) break;
      if (
        parent.querySelectorAll?.("input:not([type=hidden]),textarea,select")
          ?.length > 1
      )
        break;
      const prompt = parent.querySelector?.(
        ':scope > legend,:scope > label,:scope > [data-testid*="label"],:scope > [class*="question-title"],:scope > [class*="field-label"]',
      );
      if (prompt && prompt !== child && !hasControl(prompt) && asText(prompt))
        return asText(prompt);
      child = parent;
    }
    return "";
  };
  const ukg = location.hostname.endsWith(".ukg.net");
  const usPosting =
    workday && /(?:,|%2c)(?:-|%20)*us\//i.test(location.pathname);
  const labelOf = (el) => {
    if (ukg && /^(from|to) (month|year)$/i.test(el.getAttribute("aria-label")))
      return el.getAttribute("aria-label");
    const referenced = (attr) =>
      (el.getAttribute(attr) || "")
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => asText(document.getElementById(id)))
        .filter(Boolean)
        .join(" ");
    const labelled = referenced("aria-labelledby");
    const native = asText(el.labels?.[0]) || asText(el.labels?.[1]);
    const isBtn =
      el.tagName === "BUTTON" && el.getAttribute("aria-haspopup") === "listbox";
    const ariaRaw = meaningful(el.getAttribute("aria-label"));
    const aria = isBtn
      ? ariaRaw
          .replace(
            /\s+(?:select one|choose one|select|choose)(?:\s+(?:required|optional))?$/i,
            "",
          )
          .replace(/\s+(?:required|optional)$/i, "")
          .trim()
      : ariaRaw;
    if (el.type === "radio" || el.getAttribute("role") === "radio")
      return aria || native || labelled || asText(el);
    const nearby = questionTextOf(el);
    const direct = labelled || native || aria;
    if (
      nearby &&
      (/\?$/.test(nearby) ||
        /^(?:field|input|question|response|answer)[\s_\d-]*$/i.test(direct)) &&
      (!direct ||
        /^(?:yes|no|select|choose|search|type|answer|question|response|field|input)\b/i.test(
          direct,
        ))
    )
      return nearby;
    if (direct || nearby) return (direct || nearby).slice(0, 500);
    const hint = referenced("aria-describedby");
    if (hint.endsWith("?")) return hint.slice(0, 500);
    return (
      [el.placeholder, el.name, el.id]
        .map(meaningful)
        .find(
          (s) => s && !/^[\d_-]+$|[a-f\d]{8}-[a-f\d]{4}-|^:r\w+:$/i.test(s),
        ) || ""
    );
  };
  const rippling = location.hostname === "ats.rippling.com";
  const pressedGroup = (el) =>
    el.matches?.('[role="group"]:has(button[type=button][aria-pressed])');
  const selectedRadio = (o) =>
    o.getAttribute("aria-checked") === "true" ||
    o.getAttribute("aria-pressed") === "true";
  const controls = [
    ...document.querySelectorAll(
      'input,textarea,select,[role="combobox"],[role="radiogroup"],[role="group"]:has(button[type=button][aria-pressed]),button[aria-haspopup="listbox"]',
    ),
  ];
  // Fingerprint visible structure only. Do not open menus, read answers or
  // send page content to Homebase while waiting for a step to change.
  const login = controls.some(
    (el) => el.type === "password" && el.getClientRects?.().length,
  );
  const structure = () =>
    JSON.stringify([
      login,
      document
        .querySelector?.('[aria-current="step"]')
        ?.innerText?.slice(0, 140),
      ...controls.flatMap((el) => {
        if (
          el.type === "hidden" ||
          el.type === "password" ||
          el.closest?.("[hidden],[inert],[aria-hidden=true]") ||
          (el.type !== "file" && !el.getClientRects?.().length)
        )
          return [];
        const group =
          el.type === "radio" &&
          el.closest?.(
            ".form-input-container,fieldset,[role=radiogroup],.form-group",
          );
        return [
          [
            el.type,
            el.name,
            labelOf(el),
            group
              ? questionTextOf(el) ||
                questionTextOf(group) ||
                asText(group.querySelector?.("legend"))
              : "",
            el.tagName === "SELECT" ? el.options?.length : 0,
          ],
        ];
      }),
    ]);
  if (request === "watch") return [url, heading, structure()];
  const isButtonListbox = (el) =>
    el.tagName === "BUTTON" && el.getAttribute("aria-haspopup") === "listbox";
  const schoolSearch = (el) =>
    workday &&
    el.id?.endsWith("--school") &&
    el.getAttribute("data-uxi-widget-type") === "selectinput";
  const schoolChoice = (el) =>
    el
      .closest('[data-automation-id^="formField-"]')
      ?.querySelector(
        '[data-automation-id="selectedItemList"] [role="option"]',
      );
  const usedSkills = () =>
    [
      ...document.querySelectorAll(
        'button[data-automation="remove-button"][aria-label^="Remove "]',
      ),
    ].map((b) => b.getAttribute("aria-label").slice(7));
  const ukgSearch = (el) =>
    ukg && el.matches?.("input.tt-input[role=combobox]");
  const isCombo = (el) =>
    isButtonListbox(el) ||
    (!ukgSearch(el) &&
      el.getAttribute("role") === "combobox" &&
      (!!el.getAttribute("aria-labelledby") ||
        !!el.getAttribute("aria-controls") ||
        !!el.labels?.length ||
        !!el.getAttribute("aria-label") ||
        el.getAttribute("aria-haspopup") === "listbox" ||
        !!el.closest?.(".select__control") ||
        !!el.closest?.(".Select-control")));
  const isRadioGroup = (el) =>
    el.getAttribute("role") === "radiogroup" || pressedGroup(el);
  const emptyCombo = (el) => {
    if (
      el
        .closest?.(".Select")
        ?.querySelector?.(".Select-value-label")
        ?.innerText?.trim()
    )
      return false;
    const single = el
      .closest?.(".select")
      ?.querySelector?.(".select__single-value")
      ?.innerText?.trim();
    if (single) return false;
    if (el.value) return false;
    const text = (el.innerText || "")
      .trim()
      .replace(
        /^(?:select(?: one)?|choose(?: one)?|please select(?: one)?|search)[.…]*$/i,
        "",
      )
      .trim();
    if (text) return false;
    const ariaLabel = (el.getAttribute("aria-label") || "").trim();
    if (rippling && ariaLabel && !isPlaceholderLabel(ariaLabel)) {
      return false;
    }
    return el.getAttribute("aria-expanded") !== "true";
  };
  const pause = () => new Promise((resolve) => setTimeout(resolve, 50));
  const opened = new WeakSet();
  const openCombo = (el) => {
    opened.add(el);
    el.focus();
    if (el.getAttribute("aria-expanded") !== "true") {
      if (el.closest?.(".Select-control")) {
        el.dispatchEvent(
          new MouseEvent("mousedown", {
            bubbles: true,
            cancelable: true,
            button: 0,
            view: window,
          }),
        );
      } else if (el.closest?.(".select__control")) {
        for (const type of ["mousedown", "mouseup", "click"]) {
          el.dispatchEvent(
            new MouseEvent(type, {
              bubbles: true,
              cancelable: true,
              button: 0,
              view: window,
            }),
          );
        }
      } else {
        el.click();
      }
    }
  };
  const comboList = (el) => {
    const ctrl =
      el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
    if (ctrl) {
      const byId = document.getElementById(ctrl.split(/\s+/)[0]);
      if (byId) return byId;
      return null;
    }
    const selectRoot = el.closest?.(".select");
    const legacy = el.closest?.(".Select")?.querySelector?.(".Select-menu");
    if (legacy) return legacy;
    if (selectRoot) return selectRoot;
    if (
      isButtonListbox(el) &&
      (!opened.has(el) || el.hasAttribute?.("aria-controls"))
    )
      return null;
    if (el.getAttribute("aria-expanded") === "true" || isButtonListbox(el)) {
      const openLists = [
        ...document.querySelectorAll('[role="listbox"]'),
      ].filter(
        (l) =>
          l.getClientRects().length &&
          l.getAttribute("data-automation-id") !== "selectedItemList" &&
          ![...controls].some(
            (other) =>
              other !== el &&
              l.id &&
              other.getAttribute("aria-controls") === l.id,
          ),
      );
      if (openLists.length === 1) return openLists[0];
    }
    return null;
  };
  const closeCombo = (el) => {
    if (workday && isButtonListbox(el) && el.getAttribute("aria-controls")) {
      if (comboList(el)?.getClientRects?.().length) el.click();
      return;
    }
    if (
      el.getAttribute("aria-expanded") === "true" ||
      (isButtonListbox(el) && comboList(el))
    ) {
      const target =
        isButtonListbox(el) && comboList(el)?.contains?.(document.activeElement)
          ? document.activeElement
          : el;
      target.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          code: "Escape",
          keyCode: 27,
          bubbles: true,
        }),
      );
      if (el.closest?.(".Select-control")) el.blur();
    }
  };
  async function readComboOptions(el) {
    if (!emptyCombo(el)) return [];
    const readFromList = () => {
      const list = comboList(el);
      if (!list) return null;
      if (list.getAttribute("role") !== "listbox" && !el.closest?.(".select"))
        return null;
      const nodes = [...list.querySelectorAll('[role="option"]')].filter(
        (o) =>
          o.getClientRects().length &&
          o.getAttribute("aria-disabled") !== "true",
      );
      if (!nodes.length) return null;
      const unique = [];
      const seen = new Set();
      for (const node of nodes) {
        const text = (node.innerText || "").replace(/\s+/g, " ").trim();
        if (!text || text.length > 180) continue;
        const k = clean(text);
        if (seen.has(k)) continue;
        seen.add(k);
        unique.push(text);
        if (unique.length > 80) return [];
      }
      return unique;
    };
    const existing = !isButtonListbox(el) && readFromList();
    if (existing) return existing;
    try {
      openCombo(el);
      for (let i = 0; i < 8; i++) {
        await pause();
        if (!el.isConnected || location.href !== url) break;
        const found = readFromList();
        if (found) return found;
      }
      return [];
    } catch {
      return [];
    } finally {
      closeCombo(el);
      opened.delete(el);
      if (isButtonListbox(el)) await pause();
    }
  }
  async function choose(el, m) {
    if (!emptyCombo(el) || labelOf(el) !== m.label) return false;
    openCombo(el);
    try {
      for (let i = 0; i < 24; i++) {
        await pause();
        if (
          !el.isConnected ||
          location.href !== url ||
          labelOf(el) !== m.label ||
          el.value ||
          (el.getAttribute("aria-expanded") !== "true" && !isButtonListbox(el))
        )
          break;
        const list = comboList(el);
        if (
          !list ||
          (list.getAttribute("role") !== "listbox" && !el.closest?.(".select"))
        )
          continue;
        const options = [...list.querySelectorAll('[role="option"]')].filter(
          (o) =>
            o.getClientRects().length && clean(o.innerText) === clean(m.value),
        );
        if (!options.length) continue;
        const [option] = options;
        if (
          options.length !== 1 ||
          option.disabled ||
          option.getAttribute("aria-disabled") === "true" ||
          [...list.querySelectorAll('[role="option"]')].some(
            (o) =>
              o.getAttribute("aria-selected") === "true" &&
              o.getAttribute("aria-disabled") !== "true" &&
              !isPlaceholderLabel(o.innerText),
          )
        )
          break;
        option.scrollIntoView?.({ block: "nearest" });
        if (option.closest?.(".Select-menu")) {
          option.dispatchEvent(
            new MouseEvent("mousedown", {
              bubbles: true,
              cancelable: true,
              button: 0,
              view: window,
            }),
          );
        } else if (workday && option.dispatchEvent) {
          // Workday handles the mouse press on the option before click.
          for (const type of [
            "pointerdown",
            "mousedown",
            "pointerup",
            "mouseup",
            "click",
          ]) {
            if (
              !option.isConnected ||
              (!isPlaceholderLabel(el.innerText) && el.innerText.trim())
            )
              break;
            const EventType = type.startsWith("pointer")
              ? PointerEvent
              : MouseEvent;
            option.dispatchEvent(
              new EventType(type, {
                bubbles: true,
                cancelable: true,
                button: 0,
                buttons: type.endsWith("down") ? 1 : 0,
                view: window,
              }),
            );
          }
        } else {
          option.click();
        }
        await pause();
        if (workday) {
          for (let i = 0; i < 10 && el.getAttribute("aria-controls"); i++)
            await pause();
        }
        return true;
      }
      return false;
    } finally {
      if (!workday || isPlaceholderLabel(el.innerText)) closeCombo(el);
      opened.delete(el);
      if (isButtonListbox(el)) await pause();
    }
  }
  const readLabelledBy = (node) =>
    (node?.getAttribute?.("aria-labelledby") || "")
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.innerText)
      .filter(Boolean)
      .join(" ");
  const fileLabelOf = (el) => {
    const labelEl = el.labels?.[0] || el.closest?.("label");
    return clean(
      [
        readLabelledBy(el),
        readLabelledBy(labelEl),
        el.getAttribute?.("data-testid"),
        labelEl?.getAttribute?.("data-testid"),
        labelOf(el),
        el.name,
        el.id,
      ]
        .filter(Boolean)
        .join(" ")
        .replace(/[_-]+/g, " "),
    );
  };
  const files = controls.filter((el) => el.type === "file");
  const eligibleFile = (el) =>
    !el.disabled &&
    !el.files.length &&
    !el.multiple &&
    (!el.accept || /pdf|application\/\*/i.test(el.accept));
  const resumes = files.filter((el) => {
    if (!eligibleFile(el)) return false;
    const label = fileLabelOf(el);
    if (
      /transcript|cover.?letter|passport|portfolio|identification|certificate|photo/.test(
        label,
      )
    )
      return false;
    if (amazon)
      return (
        clean(heading) === "resume" &&
        files.length === 1 &&
        !!el.closest('[data-test-component="StencilReactFileUpload"]')
      );
    return /\bresume\b|\bcv\b|curriculum vitae|resumeupload|uploadresume/i.test(
      label,
    );
  });
  const resume = resumes.length === 1 ? resumes[0] : null;
  // Workday sometimes mounts the file input only after Select file.
  // A generic drop zone could be for any document. Require a résumé-specific
  // section or heading and never replace an existing upload.
  const zones =
    workday && !resumes.length
      ? [
          ...document.querySelectorAll(
            '[data-automation-id="file-upload-drop-zone"]',
          ),
        ].filter((zone) => {
          const select = zone.querySelector(
            '[data-automation-id="select-files"]',
          );
          if (!select || select.disabled || zone.getClientRects().length === 0)
            return false;
          let section = zone.closest(
            '[data-automation-id*="resume" i], [data-automation-id^="formField-"], fieldset, section',
          );
          if (section && !/resume|cv/i.test(section.innerText || "")) {
            for (
              let parent = section.parentElement, depth = 0;
              parent && depth < 4;
              parent = parent.parentElement, depth++
            ) {
              const headings = parent.querySelectorAll(
                "h2,h3,h4,[role=heading]",
              );
              if (headings.length > 1) break;
              if (
                headings.length === 1 &&
                /^(resume|cv|resume\/cv)$/i.test(clean(headings[0].innerText))
              ) {
                section = parent;
                break;
              }
            }
          }
          if (
            !section ||
            section.querySelector(
              '[data-automation-id="file-upload-item"], [data-automation-id="delete-file"]',
            ) ||
            [...section.querySelectorAll("input[type=file]")].some(
              (el) =>
                !eligibleFile(el) &&
                !(
                  el.multiple &&
                  !el.disabled &&
                  !el.files.length &&
                  !el.accept &&
                  section.querySelector("h4")?.id === "Resume/CV-section" &&
                  section.querySelectorAll("input[type=file]").length === 1
                ),
            )
          )
            return false;
          const label = clean(
            [
              section.getAttribute("data-automation-id"),
              section.getAttribute("aria-label"),
              section.querySelector('legend,label,h2,h3,h4,[role="heading"]')
                ?.textContent,
            ]
              .join(" ")
              .replace(/[_-]/g, " "),
          );
          return (
            /\b(?:resume|cv)\b|resumeupload|uploadresume/.test(label) &&
            !/cover.?letter|transcript|portfolio|passport|photo|identification|certificate/.test(
              label,
            )
          );
        })
      : [];
  const prismZones = prism
    ? [
        ...document.querySelectorAll(".filepicker.dropzone.dz-clickable"),
      ].filter(
        (z) =>
          z.querySelector &&
          z.getClientRects?.().length &&
          !z.querySelector(".dz-preview") &&
          !z.closest("[hidden],[inert],[aria-hidden=true]"),
      )
    : [];
  const zoneFor = (pattern) =>
    prismZones.filter((z) => pattern.test(clean(questionTextOf(z))));
  if (!resumes.length)
    zones.push(...zoneFor(/^(?:resume|cv)\s*[:(*]|^(?:resume|cv)$/));
  const dropZone = zones.length === 1 ? zones[0] : null;
  const coverLetters = files.filter((el) => {
    if (!eligibleFile(el) || el === resume) return false;
    const label = fileLabelOf(el);
    if (
      /transcript|\bresume\b|\bcv\b|passport|portfolio|identification|certificate|photo/.test(
        label,
      )
    )
      return false;
    if (amazon)
      return (
        clean(heading) === "cover letter" &&
        files.length === 1 &&
        !!el.closest('[data-test-component="StencilReactFileUpload"]')
      );
    return /\bcover ?letter\b|coverletter/i.test(label);
  });
  if (!coverLetters.length)
    coverLetters.push(...zoneFor(/^cover letter(?:[:(*]|$)/));
  const coverLetter = coverLetters.length === 1 ? coverLetters[0] : null;
  const descriptionNode =
    (prism && document.querySelector(".job-content-body")) ||
    document.querySelector?.(
      '[data-testid*="description"],[class*="job-description"],[class*="posting-description"],.posting-page .section-wrapper,#content .job__description,[itemprop="description"]',
    );
  const rawDescription = (descriptionNode?.innerText || "").trim();
  const description =
    rawDescription.length >= 120 ? rawDescription.slice(0, 6000) : "";
  const prefixOnly = (el) => el.type === "tel" && /^\+1\s*$/.test(el.value);
  let filled = 0;
  const labels = [];
  const elements = new Map();
  const groups = new Set();
  let jobStart = -1,
    datePartIndex = 0;
  const dates = ["From month", "From year", "To month", "To year"];
  let employmentGroup = 0,
    existingEmployer = "";
  for (const [index, el] of controls.entries()) {
    if (
      (login && el.closest?.('form:has(input[type="password"])')) ||
      el.closest?.(
        '[class*="newsletter"],[class*="job-alert"],[class*="subscribe-form"]',
      ) ||
      (prism && el.name === "user[email]") ||
      (!isCombo(el) &&
        !isRadioGroup(el) &&
        ![
          "email",
          "tel",
          "text",
          "number",
          "url",
          "select-one",
          "textarea",
          "date",
          "radio",
          "checkbox",
        ].includes(el.type)) ||
      (el.type === "checkbox" &&
        !/\bwilling to relocate\b/i.test(labelOf(el))) ||
      el.disabled ||
      (el.readOnly && !isCombo(el)) ||
      el.closest("[hidden],[inert],[aria-hidden=true]") ||
      !el.getClientRects().length ||
      getComputedStyle(el).visibility !== "visible" ||
      (el.tagName === "INPUT" &&
        el.type === "text" &&
        !el.getAttribute("aria-label") &&
        !el.getAttribute("aria-labelledby") &&
        !el.labels?.length &&
        el.previousElementSibling &&
        isButtonListbox(el.previousElementSibling))
    )
      continue;
    if (el.tagName === "BUTTON" && el.type !== "button") continue;
    if (
      workday &&
      el.id?.endsWith("--countryPhoneCode") &&
      el
        .closest?.('[data-automation-id^="formField-"]')
        ?.querySelector?.(
          '[data-automation-id="selectedItemList"] [role="option"]',
        )
    )
      continue;
    let label = labelOf(el),
      choices = [],
      options;
    // Count even populated employer controls so reopening the sidebar cannot
    // assign the first record to a second job or use a home address at work.
    const headingKey = (label || "").replace(/[*✱:]/g, "").trim();
    const workForm = workday || ukg;
    let spin = false;
    if (workForm && /^job title$/i.test(headingKey)) {
      const company = controls
        .slice(index + 1, index + 5)
        .find((c) =>
          /^company(?: *\/ *organization)?$/i.test(
            labelOf(c).replace(/^\* */, ""),
          ),
        );
      if (company) {
        employmentGroup = index + 1;
        jobStart = index;
        existingEmployer = (company.value || "").trim().slice(0, 180);
        datePartIndex = 0;
      }
    } else if (
      workForm &&
      jobStart >= 0 &&
      /^(?:(?:from|to) )?(?:month|year(?: \(yyyy\))?)$/i.test(headingKey)
    ) {
      const part = dates[datePartIndex++];
      if (!part || !headingKey.toLowerCase().includes(part.split(" ")[1]))
        continue;
      label = part;
      spin = workday;
    } else if (
      workForm &&
      jobStart >= 0 &&
      /^(?:school or university|school|degree|type to add skills|title|first name|email|how did you hear.*)$/i.test(
        headingKey,
      )
    ) {
      employmentGroup = 0;
      jobStart = -1;
    } else if (/^(?:company name|employer(?: name)?)$/i.test(headingKey)) {
      employmentGroup = index + 1;
      existingEmployer = (el.value || "").trim().slice(0, 180);
    } else if (
      /^(?:school(?: or institution)?|institution|university|degree|major(?:\/discipline)?|first name|full name|email|home address|linkedin|website)$/i.test(
        headingKey,
      )
    ) {
      employmentGroup = 0;
    }
    if (schoolSearch(el) && schoolChoice(el)) {
      filled++;
      continue;
    }
    if (isCombo(el)) {
      if (!emptyCombo(el)) {
        filled++;
        continue;
      }
      if (!request) {
        choices = await readComboOptions(el);
      }
    } else if (isRadioGroup(el)) {
      const ariaRadios = [
        ...el.querySelectorAll(
          pressedGroup(el)
            ? "button[type=button][aria-pressed]"
            : '[role="radio"]',
        ),
      ];
      if (
        pressedGroup(el) &&
        (ariaRadios.length !== 2 ||
          ariaRadios
            .map((o) => clean(o.innerText))
            .sort()
            .join() !== "no,yes" ||
          (!el.getAttribute("aria-label") &&
            !el.getAttribute("aria-labelledby")))
      )
        continue;
      if (
        ariaRadios.some(
          (o) => o.disabled || (o.tagName === "BUTTON" && o.type !== "button"),
        )
      )
        continue;
      if (!ariaRadios.length || groups.has(el)) continue;
      groups.add(el);
      if (ariaRadios.some(selectedRadio)) {
        filled++;
        continue;
      }
      if (ariaRadios.some((o) => o.getAttribute("aria-disabled") === "true"))
        continue;
      options = ariaRadios;
      label = labelOf(el);
      choices = options.map(
        (o) =>
          labelOf(o) ||
          (o.getAttribute("data-value") || "").trim() ||
          (o.innerText || "").replace(/\s+/g, " ").trim(),
      );
    } else if (el.type === "radio") {
      let group = el.closest(
        '.form-input-container,fieldset,[role=radiogroup],[data-test-component="StencilReactRadioGroup"]',
      );
      if (!group && el.name) {
        let parent = el.parentElement;
        for (
          let depth = 0;
          parent && depth < 9;
          depth++, parent = parent.parentElement
        ) {
          if (parent.matches?.("form,body,main")) break;
          const peers = [...parent.querySelectorAll("input[type=radio]")];
          if (peers.length > 1 && peers.every((o) => o.name === el.name)) {
            group = parent;
            break;
          }
        }
      }
      if (!group || groups.has(group)) continue;
      groups.add(group);
      options = [...group.querySelectorAll("input[type=radio]")];
      if (options.some((o) => o.checked)) filled++;
      if (options.some((o) => o.checked || o.disabled || o.name !== el.name))
        continue;
      label =
        asText(
          group.querySelector(
            "legend, [role=heading], [class*=question-title], [class*=field-label], :scope > p",
          ),
        ) ||
        (group.getAttribute("aria-labelledby") ||
        group.getAttribute("aria-label")
          ? labelOf(group)
          : questionTextOf(group) || questionTextOf(el));
      choices = options.map(labelOf);
      if (
        choices.some((c) => /^yes\s+i am a veteran$/i.test(c)) &&
        choices.some((c) => /^no\s+i am not a veteran$/i.test(c))
      )
        label = "Veteran status";
    } else if (el.type === "select-one") {
      if (
        el.value &&
        !/^(select|choose|please select)\b/i.test(
          el.selectedOptions[0]?.text || "",
        )
      ) {
        filled++;
        continue;
      }
      options = [...el.options].filter((o) => o.value && !o.disabled);
      choices = options.map((o) => o.text.trim());
    } else if (el.type === "checkbox") {
      if (el.checked) {
        filled++;
        continue;
      }
      choices = ["Yes", "No"];
    } else if (el.value && !prefixOnly(el)) {
      filled++;
      continue;
    }
    if (
      !label ||
      /^(?:cover[ _-]?letter|upload cover letter|paste (?:your )?cover letter)(?:\s*\(optional\))?$/i.test(
        label,
      ) ||
      choices.length > 300 ||
      choices.some((c) => !c) ||
      /type your full name here|acknowledg|robots only|do not enter|honeypot|subscribe|signature|consent|agreement|attest|certify|i agree|acknowledge|privacy|pass(word|code)|social security|\bssn\b|passport|verification code|one.time code|captcha|date of birth|bank account|credit card|national id|driver.?s license|identity verification/i.test(
        label,
      ) ||
      choices.some((c) => /\bconsent\b/i.test(c)) ||
      /one-time-code|password|cc-|bday/.test(el.autocomplete || "")
    )
      continue;
    const link = ukg && el.id?.match(/^Link(Name|Url)(\d+)$/);
    const pairEmpty =
      link &&
      ["Name", "Url"].every((kind) => {
        const other = document.getElementById("Link" + kind + link[2]);
        return (
          other &&
          !other.value &&
          !other.disabled &&
          other.getClientRects().length
        );
      });
    labels.push({
      ...(ukg &&
        label === "Skills" &&
        el.getAttribute("data-automation") === "item-typeahead" && {
          skillPicker: true,
          usedSkills: usedSkills(),
        }),
      ...(usPosting && { usPosting }),
      ...(pairEmpty && {
        linkSlot: Number(link[2]),
        linkKind: link[1] === "Name" ? "title" : "url",
      }),
      ...(spin && { spin }),
      ...(label !== labelOf(el) &&
        /^(From|To) (month|year)$/.test(label) && {
          rawDateLabel: labelOf(el),
        }),
      ...(employmentGroup && { employmentGroup, existingEmployer }),
      index,
      label,
      choices,
      type: isCombo(el)
        ? "combobox"
        : isRadioGroup(el)
          ? "radiogroup"
          : el.type,
    });
    elements.set(index, { el, options });
  }
  const scan = {
    login,
    structure: structure(),
    url,
    title: document.title,
    heading,
    role: role.trim().slice(0, 180),
    amazon,
    company,
    labels,
    filled,
    hasResume: !!resume || !!dropZone,
    hasCoverLetter: !!coverLetter,
    hasDescription: !!description,
    description,
    text: document.title + " " + document.body.innerText,
  };
  if (!request || request === "check") return scan;
  if (
    request.url !== url ||
    request.title !== document.title ||
    request.heading !== heading ||
    request.role !== scan.role
  )
    throw Error("Page changed. Reopen Homebase.");
  if (request.file) {
    const { pdf, name, target: fileTarget } = request.file;
    const isCover = fileTarget === "cover-letter";
    const destination = isCover ? coverLetter : resume || dropZone;
    if (
      !destination ||
      !pdf?.startsWith("JVBER") ||
      pdf.length > 6500000 ||
      !/\.pdf$/i.test(name)
    )
      throw Error(
        isCover ? "Check the cover letter field." : "Check the résumé field.",
      );
    const file = new File(
      [Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0))],
      name,
      { type: "application/pdf" },
    );
    const transfer = new DataTransfer();
    transfer.items.add(file);
    if (destination === dropZone || prismZones.includes(destination)) {
      for (const type of ["dragenter", "dragover", "drop"])
        destination.dispatchEvent(
          new DragEvent(type, {
            dataTransfer: transfer,
            bubbles: true,
            cancelable: true,
          }),
        );
    } else {
      destination.files = transfer.files;
      destination.dispatchEvent(
        new Event("input", { bubbles: true, composed: true }),
      );
      destination.dispatchEvent(new Event("change", { bubbles: true }));
    }
    for (let i = 0; i < 24; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (
        document.body.innerText.includes(name) &&
        !/uploading|upload failed/i.test(document.body.innerText)
      )
        return { shown: true };
    }
    return { shown: false };
  }
  const written = [];
  // Apply country before region. Hirebridge resets state on country change.
  // Only select options still present on the approved, connected control.
  const country = (m) => Number(/^country(?:\s*\/\s*region)?$/i.test(m.label));
  for (const m of [...request.matches].sort(
    (a, b) => country(b) - country(a),
  )) {
    const confirm = (check) => written.push({ index: m.index, check });
    const field = labels.find(
      (f) =>
        f.index === m.index &&
        f.label === m.label &&
        f.type === m.type &&
        f.linkSlot === m.linkSlot &&
        f.linkKind === m.linkKind &&
        f.existingEmployer === m.existingEmployer &&
        f.employmentGroup === m.employmentGroup,
    );
    if (!field || location.href !== url || !m.value.trim()) continue;
    let { el, options } = elements.get(m.index);
    if (
      !el.isConnected ||
      el.disabled ||
      (el.readOnly && !isCombo(el)) ||
      !el.getClientRects().length
    )
      continue;
    if (field.skillPicker) {
      if (
        !m.skillPicker ||
        el.value ||
        m.value.length > 80 ||
        /[,\n]/.test(m.value) ||
        usedSkills().some((v) => clean(v) === clean(m.value))
      )
        continue;
      const group = el.parentElement?.parentElement?.parentElement;
      const add = group?.querySelector(
        'button[type="button"][data-automation="item-add-button"]',
      );
      if (
        !add ||
        clean(add.innerText) !== "add" ||
        !add.getClientRects().length
      )
        continue;
      el.focus();
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set;
      set.call(el, m.value);
      el.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          data: m.value,
          inputType: "insertText",
        }),
      );
      el.dispatchEvent(
        new KeyboardEvent("keyup", { key: m.value.at(-1), bubbles: true }),
      );
      el.dispatchEvent(new Event("change", { bubbles: true }));
      for (let i = 0; i < 12 && add.disabled; i++) await pause();
      if (
        add.isConnected &&
        !add.disabled &&
        el.value === m.value &&
        location.href === url
      )
        add.click();
      confirm(() => usedSkills().some((v) => clean(v) === clean(m.value)));
      continue;
    }
    if (schoolSearch(el) || ukgSearch(el)) {
      if (
        el.value ||
        (schoolSearch(el) && schoolChoice(el)) ||
        labelOf(el) !== m.label
      )
        continue;
      el.focus();
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set;
      setter.call(el, m.value);
      el.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          data: m.value,
          inputType: "insertText",
        }),
      );
      await pause();
      if (schoolSearch(el)) {
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true,
          }),
        );
        for (let i = 0; i < 40 && !schoolChoice(el); i++) await pause();
        confirm(() => clean(schoolChoice(el)?.innerText) === clean(m.value));
      } else {
        for (let i = 0; i < 15; i++) {
          await pause();
          const choices = [
            ...(el
              .closest(".twitter-typeahead")
              ?.querySelectorAll(".tt-suggestion") || []),
          ].filter(
            (o) =>
              o.getClientRects().length &&
              clean(o.innerText) === clean(m.value),
          );
          if (choices.length === 1) {
            choices[0].click();
            break;
          }
        }
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.blur();
        confirm(
          () => el.isConnected && el.value === m.value && el.validity.valid,
        );
      }
      continue;
    }
    if (field.spin) {
      if (el.value || !/^([01]\d|(?:19|20)\d{2})$/.test(m.value)) continue;
      el.focus();
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set;
      const month = m.label.endsWith("month");
      const parts = month ? [m.value] : [...m.value];
      for (const key of parts) {
        if (!el.isConnected || location.href !== url) break;
        set.call(el, el.value + key);
        el.dispatchEvent(
          new InputEvent("input", {
            data: key,
            inputType: month ? "insertFromPaste" : "insertText",
            bubbles: true,
          }),
        );
        await pause();
      }
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.blur();
      confirm(
        () =>
          el.isConnected &&
          Number(el.getAttribute("aria-valuetext") || el.value) ===
            Number(m.value),
      );
      continue;
    }
    if (field.type === "combobox") {
      if (await choose(el, m))
        confirm(
          () =>
            el.isConnected &&
            el.getAttribute("aria-expanded") !== "true" &&
            [
              el.value,
              el.innerText,
              el.getAttribute("aria-label"),
              el.closest?.(".select")?.querySelector?.(".select__single-value")
                ?.innerText,
              el.closest?.(".Select")?.querySelector?.(".Select-value-label")
                ?.innerText,
              el.parentElement?.innerText,
            ].some((s) => clean(s) === clean(m.value)),
        );
      continue;
    }
    if (el.type === "checkbox") {
      if (
        !el.checked &&
        /^yes$/i.test(m.value.trim()) &&
        /\bwilling to relocate\b/i.test(labelOf(el))
      )
        el.click();
      confirm(() => el.isConnected && el.checked === /^yes$/i.test(m.value.trim()));
      continue;
    }
    if (options) {
      let choices = field.choices;
      if (el.type === "select-one") {
        if (labelOf(el) !== (field.rawDateLabel || m.label)) continue;
        options = [...el.options].filter((o) => o.value && !o.disabled);
        choices = options.map((o) => o.text.trim());
      }
      const ids = choices.flatMap((c, i) =>
        clean(c) === clean(m.value) ? [i] : [],
      );
      if (ids.length !== 1) continue;
      const option = options[ids[0]];
      if (field.type === "radiogroup") {
        if (
          !options.some(selectedRadio) &&
          option.isConnected &&
          option.getAttribute("aria-disabled") !== "true"
        )
          option.click();
        confirm(() => option.isConnected && selectedRadio(option));
        continue;
      }
      if (el.type === "radio") {
        if (
          !options.some((o) => o.checked) &&
          option.isConnected &&
          !option.disabled
        )
          option.click();
        confirm(() => option.isConnected && option.checked);
        continue;
      }
      if (
        el.value &&
        !/^(select|choose|please select)\b/i.test(
          el.selectedOptions[0]?.text || "",
        )
      )
        continue;
      m.value = option.value;
    } else if (
      (el.value && !prefixOnly(el)) ||
      labelOf(el) !== (field.rawDateLabel || m.label)
    )
      continue;
    if (prefixOnly(el) && m.value.replace(/\D/g, "").length === 10)
      m.value = "+1" + m.value.replace(/\D/g, "");
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      "value",
    )?.set;
    if (!setter) continue;
    setter.call(el, m.value);
    for (const type of ["input", "change"])
      el.dispatchEvent(new Event(type, { bubbles: true }));
    if (country(m)) for (let i = 0; i < 6; i++) await pause();
    confirm(() => {
      // Some controlled forms replace the underlying node during validation.
      const current = el.isConnected
        ? el
        : el.id && document.getElementById(el.id);
      return (
        current &&
        current.type === el.type &&
        current.name === el.name &&
        (current === el || labelOf(current) === m.label) &&
        (current.value === m.value ||
          (/phone/i.test(m.label) &&
            current.value.replace(/\D/g, "") === m.value.replace(/\D/g, ""))) &&
        current.validity?.valid !== false &&
        current.getAttribute("aria-invalid") !== "true"
      );
    });
  }
  await new Promise((resolve) => setTimeout(resolve, workday ? 600 : 200));
  const filledIndexes = written
    .filter(({ check }) => location.href === url && check())
    .map(({ index }) => index);
  return { count: filledIndexes.length, filledIndexes };
}

export function reviewRows(labels, fields, drafts = [], work, targetCompany = "") {
  const scoped = new Set();
  const known = matchPage(labels, fields, work, scoped, targetCompany);
  const nonHispanic =
    matchPage([{ index: -1, label: "Are you Hispanic/Latino?" }], fields)[0]
      ?.value?.trim()
      .toLowerCase() === "no";
  return labels.map((field) => {
    const saved = known.find((m) => m.index === field.index);
    // Ask for a reviewable draft on any unresolved ordinary screening question.
    // Identity disclosures must be supplied explicitly, never inferred.
    const factual = scoped.has(field.index) || field.type === "date" || field.skillPicker ||
      /\b(race|racial|ethnic\w*|hispanic|latino|gender|sex|veteran\w*|disabilit\w*|pronouns?|linkedin|website|github|tobacco|nicotine|consent|signature|attest|privacy|social security|password|date of birth)\b/i.test(field.label) ||
      /^(name|first name|last name|full name|email|email address|phone|city|address|zip|postal code|search|url|link title)$/i.test(field.label.trim());
    const draft = !factual &&
      drafts.find(
        (q) => q.id === String(field.index) && q.question === field.label,
      );
    const hispanicField =
      /^ethnic origin$/i.test(field.label) &&
      field.choices?.some((c) => /^not hispanic\/latino$/i.test(c));
    const value =
      saved?.value ||
      (nonHispanic && hispanicField ? "Not Hispanic/Latino" : "") ||
      draft?.answer ||
      "";
    const choices = field.choices || [];
    const normChoice = (s) =>
      (s || "")
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .replace(/[’‘]/g, "'")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
    let selected = choices.length
      ? choices.find((c) => normChoice(c) === normChoice(value))
      : value;
    if(!selected && saved && choices.length) {
      // Strip presentation labels only. Do not erase qualifiers like
      // "not a protected veteran" or ancestry-specific subcategories.
      const optionKey = text => {
        const v = normChoice(text).replace(/^\d+\s*[.)-]\s*/, "").replace(/\s+\(united states(?: of america)?\)$/, "");
        if (/\b(gender|sex)\b/i.test(field.label)) {
          if (/^(man|male|cis(?:gender)? man|man \(male\)|male \(man\))$/.test(v)) return "male";
          if (/^(woman|female|cis(?:gender)? woman|woman \(female\)|female \(woman\))$/.test(v)) return "female";
          if (/^(non[- ]?binary|genderqueer)$/.test(v)) return "non-binary";
        }
        if (/\b(hispanic|latino|ethnic origin)\b/i.test(field.label)) {
          if (/^(no|non[- ]?hispanic|not hispanic(?:\s*\/\s*|\s+or\s+)latino|no,?\s*not hispanic(?:\s*\/\s*|\s+or\s+)latino)$/.test(v)) return "not-hispanic";
          if (/^(yes|hispanic(?:\s*\/\s*|\s+or\s+)latino|yes,?\s*hispanic(?:\s*\/\s*|\s+or\s+)latino)$/.test(v)) return "hispanic";
        }
        if (/\bdisabilit/i.test(field.label)) {
          if (/^(?:no disability|no,?\s*i do(?: not|n't) have a disability(?: and have not had one in the past)?|i do not have a disability|no)$/.test(v)) return "no-disability";
        }
        if (/\bveteran/i.test(field.label) && /^(?:no[,. ]+)?i am not a (?:protected )?veteran[.]?$|^non[- ]?veteran$|^not a (?:protected )?veteran$|^i do not identify as a protected veteran[.]?$|^no$/.test(v)) return "non-veteran";
        return v;
      };
      const equivalents=choices.filter(c=>optionKey(c)===optionKey(value));
      if(equivalents.length===1) selected=equivalents[0];
    }
    if (
      !selected &&
      saved &&
      /^major$/i.test(field.label) &&
      /^computer science\b/i.test(value)
    )
      selected = choices.find((c) => /^computer science$/i.test(c));
    if (
      !selected &&
      saved &&
      /^degree$/i.test(field.label) &&
      /^(?:bachelor|b\.?s\.?$)/i.test(value)
    ) {
      const opts = choices.filter((c) =>
        /^(?:bachelor(?:'s)?(?: degree)?|bachelor of science|b\.?s\.?)$/i.test(
          c,
        ),
      );
      if (opts.length === 1) selected = opts[0];
    }
    if (
      !selected &&
      saved &&
      /^country(?:\s*\/\s*region)?$/i.test(field.label)
    ) {
      const us = /^(?:United States(?: of America)?|USA?|U\.S\.(?:A\.)?)$/i;
      const equivalents = choices.filter((c) => us.test(c.trim()));
      if (us.test(value) && equivalents.length === 1) selected = equivalents[0];
    }
    if (
      !selected &&
      saved &&
      /^state(?:\s*\/\s*province)?$/i.test(field.label.replace(/:$/, ""))
    ) {
      const states =
        "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming";
      const state = (s) =>
        states
          .split("|")
          .find((pair) =>
            [pair.slice(0, 2), pair.slice(3)].some(
              (part) => normChoice(part) === normChoice(s),
            ),
          );
      const match = state(value);
      const equivalents = match && choices.filter((c) => state(c) === match);
      if (equivalents?.length === 1) selected = equivalents[0];
    }
    if (
      !selected &&
      saved &&
      /\brace\b/i.test(field.label) &&
      /^white$/i.test(value)
    ) {
      const equivalent = choices.filter(
        (c) =>
          /^white\s*\/\s*caucasian$/i.test(c) ||
          (nonHispanic && /^white \(not hispanic or latino\)$/i.test(c)),
      );
      if (equivalent.length === 1) selected = equivalent[0];
    }
    if (
      !selected &&
      saved &&
      /\bveteran\b/i.test(field.label) &&
      /^(?:(?:no )?i am not a veteran|non[- ]?veteran|not a veteran|no)$/i.test(
        value,
      )
    ) {
      const equivalent = choices.filter((c) =>
        /^(?:i am not a protected veteran|(?:no\s+)?i am not a veteran|no)$/i.test(
          c.trim(),
        ),
      );
      if (equivalent.length === 1) selected = equivalent[0];
    }
    return {
      ...field,
      ...(factual && { factual: true }),
      ...(scoped.has(field.index) && { employment: true }),
      value: selected || "",
      source:
        (saved || (hispanicField && nonHispanic)) && selected
          ? "Saved"
          : draft && selected
            ? "Gemini"
            : "Needs answer",
    };
  });
}
