export function matchPage(labels, fields) {
  const normalize = (s) =>
    s
      .toLowerCase()
      .replace(/[✱*?:._-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const aliases = {
    firstname: "first name",
    "given name": "first name",
    lastname: "last name",
    surname: "last name",
    "family name": "last name",
    "email address": "email",
    "phone number": "phone",
    "mobile phone": "phone",
    "mobile number": "phone",
    "linkedin profile": "linkedin",
    "linkedin url": "linkedin",
    "github url": "github",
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
    const n = normalize(label).replace(/\s*\(required\)$/, "");
    return Object.hasOwn(aliases, n) ? aliases[n] : n;
  };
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
    const value = bank.get(q);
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
  const controls = [...document.querySelectorAll("input,textarea,select")];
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
      ].includes(el.type) ||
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
    if (el.type === "radio") {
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
    labels.push({ index, label, choices, type: el.type });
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
  return labels.map((field) => {
    const saved = known.find((m) => m.index === field.index);
    const draft = drafts.find(
      (q) => q.id === String(field.index) && q.question === field.label,
    );
    const value = saved?.value || draft?.answer || "";
    const choices = field.choices || [];
    const selected = choices.length
      ? choices.find((c) => c.toLowerCase() === value.toLowerCase())
      : value;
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
