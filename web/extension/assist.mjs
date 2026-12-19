// Injected only for a toolbar click on the current page. Only send matched
// values to this document, never the complete Experience Bank.
export function readPage() {
  const controls = [...document.querySelectorAll("input,textarea,select")];
  const labels = controls
    .map((el, index) => {
      if (
        ![
          "text",
          "email",
          "tel",
          "number",
          "url",
          "select-one",
          "textarea",
          "date",
        ].includes(el.type) ||
        el.disabled ||
        el.readOnly ||
        el.value ||
        !el.getClientRects().length ||
        el.closest("[hidden],[inert],[aria-hidden=true]") ||
        getComputedStyle(el).visibility !== "visible"
      )
        return null;
      const label = (
        el.labels?.[0]?.innerText ||
        el.getAttribute("aria-label") ||
        el.placeholder ||
        el.name ||
        ""
      )
        .trim()
        .slice(0, 500);
      return { index, label };
    })
    .filter(Boolean);
  return {
    url: location.href,
    title: document.title,
    labels,
    text: document.title + " " + document.body.innerText,
  };
}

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

export function writePage(url, matches) {
  if (location.href !== url) return 0;
  const controls = [...document.querySelectorAll("input,textarea,select")];
  let count = 0;
  for (const { index, label, value } of matches) {
    const el = controls[index];
    if (
      !el ||
      !el.isConnected ||
      el.value ||
      el.readOnly ||
      el.disabled ||
      !el.getClientRects().length ||
      location.href !== url ||
      (
        el.labels?.[0]?.innerText ||
        el.getAttribute("aria-label") ||
        el.placeholder ||
        el.name ||
        ""
      )
        .trim()
        .slice(0, 500) !== label
    )
      continue;
    let selected = value;
    if (el.type === "select-one") {
      const options = [...el.options].filter(
        (o) =>
          !o.disabled &&
          o.text.trim().toLowerCase() === value.trim().toLowerCase(),
      );
      if (options.length !== 1) continue;
      selected = options[0].value;
    }
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      "value",
    )?.set;
    if (!setter) continue;
    setter.call(el, selected);
    for (const event of ["input", "change"])
      el.dispatchEvent(new Event(event, { bubbles: true }));
    if (el.value === selected) count++;
  }
  return count;
}
