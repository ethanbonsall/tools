export function matchPage(labels, fields, work, scoped = new Set()) {
  const normalize = (s) =>
    s
      .toLowerCase()
      .replace(/[✱*?:.,_/\-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const aliases = {
    "personal email address": "email",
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
    "school or institution": "school",
    institution: "school",
    "institution name": "school",
    "major discipline": "discipline",
    "discipline major": "discipline",
    "major or discipline": "discipline",
    "field of study major": "discipline",
    "academic major": "discipline",
    "area of study": "discipline",
    "cumulative gpa": "gpa",
    "graduation year": "end date year",
    "graduation month": "end date month",
    "expected graduation date": "graduation date",
    "portfolio link": "portfolio",
    "portfolio website": "portfolio",
    "are you hispanic or latino": "are you hispanic latino",
    "are you hispanic latino": "are you hispanic latino",
    "please identify your gender": "gender",
    "please select your gender": "gender",
    "please identify your veteran status": "veteran status",
    "please identify your disability status": "disability status",
    firstname: "first name",
    "given name": "first name",
    lastname: "last name",
    surname: "last name",
    "family name": "last name",
    "email address": "email",
    "phone number": "phone",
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
    const n = normalize(label).replace(/\s*\((?:required|optional)\)$/, "");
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
        /\bsponsorship\b/i.test(q) && a?.trim().toLowerCase() === "yes",
    );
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
  const available = new Set(history);
  let group;
  let employer;
  let inWork = false;
  const eduStart = labels.findIndex((item) =>
    /^(school|discipline|degree|graduation date)$/.test(key(item.label)),
  );
  return labels.flatMap(({ index, label }, pos) => {
    const q = key(label);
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
      (q === "website" && bank.get("portfolio")) ||
      (q === "portfolio" && bank.get("website"));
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
    if (inWork && columns.has(q)) {
      scoped.add(index);
      value = employer?.[columns.get(q)] || "";
    } else if (!value && q === "end date" && eduStart >= 0 && pos > eduStart) {
      value = bank.get("graduation date") || "";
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
  const heading = document.querySelector("h1")?.innerText?.trim() || "";
  const lever = location.hostname === "jobs.lever.co";
  const greenhouse = /^(job-)?boards\.greenhouse\.io$/.test(location.hostname);
  const ripplingHost = location.hostname === "ats.rippling.com";
  const slugCompany =
    lever || greenhouse || ripplingHost
      ? (location.pathname.split("/")[1] || "")
          .replace(/[-_]+/g, " ")
          .replace(/^(?:careers|jobs)\s+at\s+/i, "")
          .replace(/\s+(?:careers|jobs)$/i, "")
          .trim()
      : "";
  const company = /^(jobs?|apply|careers?)$/i.test(slugCompany)
    ? ""
    : slugCompany;
  const rawRole =
    (lever
      ? document.querySelector(".posting-headline h2")?.innerText
      : amazon
        ? document.querySelector('a[href*="/jobs/job/"]')?.innerText
        : heading) || document.title;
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
    const fieldWrap = el.closest?.('[data-testid="field"]');
    const formFieldLabel = asText(
      el.closest?.('[data-automation-id^="formField-"]')?.querySelector?.("label"),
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
  const labelOf = (el) => {
    const referenced = (attr) =>
      (el.getAttribute(attr) || "")
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => asText(document.getElementById(id)))
        .filter(Boolean)
        .join(" ");
    const labelled = referenced("aria-labelledby");
    const native = asText(el.labels?.[0]);
    const isBtn =
      el.tagName === "BUTTON" && el.getAttribute("aria-haspopup") === "listbox";
    const ariaRaw = meaningful(el.getAttribute("aria-label"));
    const aria = isBtn
      ? ariaRaw.replace(/\s+(?:select one|choose one|select|choose)$/i, "").trim()
      : ariaRaw;
    if (el.type === "radio" || el.getAttribute("role") === "radio")
      return native || aria || labelled || asText(el);
    const nearby = questionTextOf(el);
    const direct = labelled || native || aria;
    if (
      nearby &&
      /\?$/.test(nearby) &&
      (!direct ||
        /^(?:yes|no|select|choose|search|type|answer|question|response)\b/i.test(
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
  const controls = [
    ...document.querySelectorAll(
      'input,textarea,select,[role="combobox"],[role="radiogroup"],button[aria-haspopup="listbox"]',
    ),
  ];
  const isButtonListbox = (el) =>
    el.tagName === "BUTTON" && el.getAttribute("aria-haspopup") === "listbox";
  const isCombo = (el) =>
    isButtonListbox(el) ||
    (el.getAttribute("role") === "combobox" &&
      (!!el.getAttribute("aria-labelledby") ||
        !!el.getAttribute("aria-controls") ||
        !!el.labels?.length ||
        !!el.getAttribute("aria-label") ||
        el.getAttribute("aria-haspopup") === "listbox" ||
        !!el.closest?.(".select__control")));
  const isRadioGroup = (el) => el.getAttribute("role") === "radiogroup";
  const emptyCombo = (el) => {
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
  const openCombo = (el) => {
    el.focus();
    if (el.getAttribute("aria-expanded") !== "true") {
      if (el.closest?.(".select__control")) {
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
    }
    const selectRoot = el.closest?.(".select");
    if (selectRoot) return selectRoot;
    if (el.getAttribute("aria-expanded") === "true" || isButtonListbox(el)) {
      const openLists = [
        ...document.querySelectorAll('[role="listbox"]'),
      ].filter((l) => l.getClientRects().length);
      if (openLists.length === 1) return openLists[0];
    }
    return null;
  };
  const closeCombo = (el) => {
    if (
      el.getAttribute("aria-expanded") === "true" ||
      (isButtonListbox(el) && comboList(el))
    ) {
      el.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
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
    const existing = readFromList();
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
    }
  }
  async function choose(el, m) {
    if (!emptyCombo(el) || labelOf(el) !== m.label) return false;
    openCombo(el);
    try {
      for (let i = 0; i < 14; i++) {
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
          list.querySelector('[aria-selected="true"]')
        )
          break;
        option.click();
        await pause();
        return true;
      }
      return false;
    } finally {
      closeCombo(el);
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
  const workday = /(^|\.)(?:myworkdayjobs|myworkdaysite)\.com$/i.test(
    location.hostname,
  );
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
          const section = zone.closest(
            '[data-automation-id*="resume" i], [data-automation-id^="formField-"], fieldset, section',
          );
          if (
            !section ||
            section.querySelector(
              '[data-automation-id="file-upload-item"], [data-automation-id="delete-file"]',
            ) ||
            [...section.querySelectorAll("input[type=file]")].some(
              (el) => !eligibleFile(el),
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
  const coverLetter = coverLetters.length === 1 ? coverLetters[0] : null;
  const descriptionNode = document.querySelector?.(
    '[data-testid*="description"],[class*="job-description"],[class*="posting-description"],.posting-page .section-wrapper,#content .job__description,[itemprop="description"]',
  );
  const rawDescription = (descriptionNode?.innerText || "").trim();
  const description =
    rawDescription.length >= 120 ? rawDescription.slice(0, 6000) : "";
  let filled = 0;
  const labels = [];
  const elements = new Map();
  const groups = new Set();
  let employmentGroup = 0,
    existingEmployer = "";
  for (const [index, el] of controls.entries()) {
    if (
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
        ].includes(el.type)) ||
      el.disabled ||
      el.readOnly ||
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
    let label = labelOf(el),
      choices = [],
      options;
    // Count even populated employer controls so reopening the sidebar cannot
    // assign the first record to a second job or use a home address at work.
    const headingKey = (label || "").replace(/[*✱:]/g, "").trim();
    if (/^(?:company name|employer(?: name)?)$/i.test(headingKey)) {
      employmentGroup = index + 1;
      existingEmployer = (el.value || "").trim().slice(0, 180);
    } else if (
      /^(?:school(?: or institution)?|institution|university|degree|major(?:\/discipline)?|first name|full name|email|home address|linkedin|website)$/i.test(
        headingKey,
      )
    ) {
      employmentGroup = 0;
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
      const ariaRadios = [...el.querySelectorAll('[role="radio"]')];
      if (!ariaRadios.length || groups.has(el)) continue;
      groups.add(el);
      if (ariaRadios.some((o) => o.getAttribute("aria-checked") === "true")) {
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
        'fieldset,[role=radiogroup],[data-test-component="StencilReactRadioGroup"]',
      );
      if (!group && el.name) {
        let parent = el.parentElement;
        for (
          let depth = 0;
          parent && depth < 5;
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
          : questionTextOf(group));
      choices = options.map(labelOf);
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
    } else if (el.value) {
      filled++;
      continue;
    }
    if (
      !label ||
      /^(?:cover[ _-]?letter|upload cover letter|paste (?:your )?cover letter)(?:\s*\(optional\))?$/i.test(
        label,
      ) ||
      choices.length > 80 ||
      choices.some((c) => !c) ||
      /signature|consent|agreement|attest|certify|i agree|acknowledge|privacy|pass(word|code)|social security|\bssn\b|passport|verification code|one.time code|captcha|date of birth|bank account|credit card|national id|driver.?s license|identity verification/i.test(
        label,
      ) ||
      choices.some((c) => /\bconsent\b/i.test(c)) ||
      /one-time-code|password|cc-|bday/.test(el.autocomplete || "")
    )
      continue;
    labels.push({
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
  if (!request) return scan;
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
    if (destination === dropZone) {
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
  for (const m of request.matches) {
    const field = labels.find(
      (f) =>
        f.index === m.index &&
        f.label === m.label &&
        f.type === m.type &&
        f.existingEmployer === m.existingEmployer &&
        f.employmentGroup === m.employmentGroup,
    );
    if (!field || location.href !== url || !m.value.trim()) continue;
    const { el, options } = elements.get(m.index);
    if (
      !el.isConnected ||
      el.disabled ||
      el.readOnly ||
      !el.getClientRects().length
    )
      continue;
    if (field.type === "combobox") {
      if (await choose(el, m))
        written.push(
          () =>
            el.isConnected &&
            el.getAttribute("aria-expanded") !== "true" &&
            [
              el.value,
              el.innerText,
              el.getAttribute("aria-label"),
              el.closest?.(".select")?.querySelector?.(".select__single-value")
                ?.innerText,
              el.parentElement?.innerText,
            ].some((s) => clean(s) === clean(m.value)),
        );
      continue;
    }
    if (options) {
      const ids = field.choices.flatMap((c, i) =>
        clean(c) === clean(m.value) ? [i] : [],
      );
      if (ids.length !== 1) continue;
      const option = options[ids[0]];
      if (field.type === "radiogroup") {
        if (
          !options.some((o) => o.getAttribute("aria-checked") === "true") &&
          option.isConnected &&
          option.getAttribute("aria-disabled") !== "true"
        )
          option.click();
        written.push(() => option.getAttribute("aria-checked") === "true");
        continue;
      }
      if (el.type === "radio") {
        if (
          !options.some((o) => o.checked) &&
          option.isConnected &&
          !option.disabled
        )
          option.click();
        written.push(() => option.checked);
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
    } else if (el.value || labelOf(el) !== m.label) continue;
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      "value",
    )?.set;
    if (!setter) continue;
    setter.call(el, m.value);
    for (const type of ["input", "change"])
      el.dispatchEvent(new Event(type, { bubbles: true }));
    written.push(
      () =>
        el.isConnected && el.value === m.value && el.validity?.valid !== false,
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
  return { count: written.filter((check) => check()).length };
}

export function reviewRows(labels, fields, drafts = [], work) {
  const scoped = new Set();
  const known = matchPage(labels, fields, work, scoped);
  const nonHispanic =
    matchPage([{ index: -1, label: "Are you Hispanic/Latino?" }], fields)[0]
      ?.value?.trim()
      .toLowerCase() === "no";
  return labels.map((field) => {
    const saved = known.find((m) => m.index === field.index);
    const factual =
      scoped.has(field.index) ||
      field.type === "date" ||
      /\b(visa|sponsorship|supervisor|company phone|reason for leaving)\b/i.test(
        field.label,
      );
    const draft =
      !factual &&
      !/\b(race|racial|ethnic\w*|hispanic|latino|gender|veteran|disabilit\w*|pronouns?|linkedin|website|github)\b/i.test(
        field.label,
      ) &&
      drafts.find(
        (q) => q.id === String(field.index) && q.question === field.label,
      );
    const value = saved?.value || draft?.answer || "";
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
      /^i am not a veteran$/i.test(value)
    ) {
      const equivalent = choices.filter((c) =>
        /^(?:i am not a protected veteran|i am not a veteran|no)$/i.test(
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
        saved && selected
          ? "Saved"
          : draft && selected
            ? "Gemini"
            : "Needs answer",
    };
  });
}
