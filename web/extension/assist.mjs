export function matchPage(labels, fields) {
  const normalize = (s) =>
    s
      .toLowerCase()
      .replace(/[✱*?:._-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const aliases = {
    "personal email address": "email",
    "contact number": "phone",
    "current employer name": "current company",
    "current title": "current job title",
    college: "school",
    "university name": "school",
    "cumulative gpa": "gpa",
    "graduation year": "end date year",
    "graduation month": "end date month",
    "expected graduation date": "graduation date",
    "portfolio link": "portfolio",
    "portfolio website": "portfolio",
    "are you hispanic or latino": "are you hispanic/latino",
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
    "identify your race": "race",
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
    return Object.hasOwn(aliases, plain) ? aliases[plain] : plain;
  };
  const exact = new Map(fields.map(([q, a]) => [normalize(q), a]));
  const bank = new Map(fields.map(([q, a]) => [key(q), a]));
  return labels.flatMap(({ index, label }) => {
    const q = key(label);
    if (
      !q ||
      /signature|consent|certif|attest|authoriz(e|ation) (us|to contact)|i agree|acknowledge|privacy|password|security number|verification code|captcha|date of birth|bank account|credit card/.test(
        q,
      )
    )
      return [];
    const value =
      exact.get(normalize(label)) ||
      bank.get(q) ||
      (q === "website" && bank.get("portfolio")) ||
      (q === "portfolio" && bank.get("website"));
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
    (value || "").normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();
  const heading = document.querySelector("h1")?.innerText?.trim() || "";
  const lever = location.hostname === "jobs.lever.co";
  const greenhouse = /^(job-)?boards\.greenhouse\.io$/.test(location.hostname);
  const company =
    lever || greenhouse
      ? location.pathname.split("/")[1]?.replace(/[-_]+/g, " ")
      : "";
  const role =
    (lever
      ? document.querySelector(".posting-headline h2")?.innerText
      : amazon
        ? document.querySelector('a[href*="/jobs/job/"]')?.innerText
        : heading) || document.title;
  const labelOf = (el) => {
    const labelled = (el.getAttribute("aria-labelledby") || "")
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.innerText)
      .filter(Boolean)
      .join(" ");
    return (
      labelled ||
      el.labels?.[0]?.innerText ||
      el.getAttribute("aria-label") ||
      el.placeholder ||
      el.name ||
      el.id ||
      ""
    )
      .trim()
      .slice(0, 500);
  };
  const rippling = location.hostname === "ats.rippling.com";
  const controls = [
    ...document.querySelectorAll(
      rippling
        ? 'input,textarea,select,div[role="combobox"][aria-labelledby]'
        : "input,textarea,select",
    ),
  ];
  const isCombo = (el) =>
    rippling &&
    el.getAttribute("role") === "combobox" &&
    !!el.getAttribute("aria-labelledby");
  const emptyCombo = (el) =>
    !el.value &&
    !el.innerText?.trim().replace(/^select[.…]*$/i, "") &&
    /^select[.…]*$/i.test(el.getAttribute("aria-label") || "") &&
    el.getAttribute("aria-expanded") === "false";
  const pause = () => new Promise((resolve) => setTimeout(resolve, 50));
  async function choose(el, m) {
    if (!emptyCombo(el) || labelOf(el) !== m.label) return false;
    el.focus();
    if (el.getAttribute("aria-expanded") !== "true") el.click();
    try {
      for (let i = 0; i < 14; i++) {
        await pause();
        if (
          !el.isConnected ||
          location.href !== url ||
          labelOf(el) !== m.label ||
          el.value ||
          el.getAttribute("aria-expanded") !== "true"
        )
          break;
        const list = document.getElementById(el.getAttribute("aria-controls"));
        if (list?.getAttribute("role") !== "listbox") continue;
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
      if (el.getAttribute("aria-expanded") === "true")
        el.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
    }
  }
  const files = controls.filter((el) => el.type === "file");
  const resumes = files.filter((el) => {
    if (
      el.disabled ||
      el.files.length ||
      el.multiple ||
      (el.accept && !/pdf|application\/\*/i.test(el.accept))
    )
      return false;
    const label = clean([labelOf(el), el.name, el.id].join(" "));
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
      label.replace(/_/g, " "),
    );
  });
  const resume = resumes.length === 1 ? resumes[0] : null;
  let filled = 0;
  const labels = [];
  const elements = new Map();
  const groups = new Set();
  for (const [index, el] of controls.entries()) {
    if (
      (!isCombo(el) &&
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
      getComputedStyle(el).visibility !== "visible"
    )
      continue;
    let label = labelOf(el),
      choices = [],
      options;
    if (isCombo(el)) {
      if (!emptyCombo(el)) {
        filled++;
        continue;
      }
    } else if (el.type === "radio") {
      const group = el.closest(
        'fieldset,[role=radiogroup],[data-test-component="StencilReactRadioGroup"]',
      );
      if (!group || groups.has(group)) continue;
      groups.add(group);
      options = [...group.querySelectorAll("input[type=radio]")];
      if (options.some((o) => o.checked)) filled++;
      if (options.some((o) => o.checked || o.disabled || o.name !== el.name))
        continue;
      label =
        group.querySelector("legend")?.innerText?.trim() || labelOf(group);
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
      choices.length > 80 ||
      choices.some((c) => !c) ||
      /signature|consent|attest|certify|i agree|acknowledge|privacy|pass(word|code)|social security|\bssn\b|passport|verification code|one.time code|captcha|date of birth|bank account|credit card|national id|driver.?s license|identity verification/i.test(
        label,
      ) ||
      /one-time-code|password|cc-|bday/.test(el.autocomplete || "")
    )
      continue;
    labels.push({
      index,
      label,
      choices,
      type: isCombo(el) ? "combobox" : el.type,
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
    hasResume: !!resume,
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
    const { pdf, name } = request.file;
    if (
      !resume ||
      !pdf?.startsWith("JVBER") ||
      pdf.length > 6500000 ||
      !/\.pdf$/i.test(name)
    )
      throw Error("Check the résumé field.");
    const file = new File(
      [Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0))],
      name,
      { type: "application/pdf" },
    );
    const transfer = new DataTransfer();
    transfer.items.add(file);
    resume.files = transfer.files;
    resume.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    resume.dispatchEvent(new Event("change", { bubbles: true }));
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
      (f) => f.index === m.index && f.label === m.label && f.type === m.type,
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
            el.getAttribute("aria-expanded") === "false" &&
            [
              el.value,
              el.innerText,
              el.getAttribute("aria-label"),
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

export function reviewRows(labels, fields, drafts = []) {
  const known = matchPage(labels, fields);
  const nonHispanic =
    matchPage([{ index: -1, label: "Are you Hispanic/Latino?" }], fields)[0]
      ?.value?.trim()
      .toLowerCase() === "no";
  return labels.map((field) => {
    const saved = known.find((m) => m.index === field.index);
    const draft =
      !/\b(race|racial|ethnic\w*|hispanic|latino|gender|veteran|disabilit\w*|pronouns?|linkedin|website|github)\b/i.test(
        field.label,
      ) &&
      drafts.find(
        (q) => q.id === String(field.index) && q.question === field.label,
      );
    const value = saved?.value || draft?.answer || "";
    const choices = field.choices || [];
    let selected = choices.length
      ? choices.find((c) => c.toLowerCase() === value.toLowerCase())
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
    return {
      ...field,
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
