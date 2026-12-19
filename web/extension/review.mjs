export function target(value) {
  try {
    const u = new URL(value);
    if (u.username || u.password || u.protocol !== "https:" || u.port) return;
    if (
      u.hostname === "jobs.lever.co" &&
      /^\/[\w-]+\/[a-f0-9-]{36}(?:\/apply)?\/?$/i.test(u.pathname)
    )
      return u.origin + u.pathname.replace(/(\/apply)?\/?$/, "") + "/apply";
    if (
      ["boards.greenhouse.io", "job-boards.greenhouse.io"].includes(
        u.hostname,
      ) &&
      /^\/[\w-]+\/jobs\/\d+\/?$/.test(u.pathname)
    )
      return "https://job-boards.greenhouse.io" + u.pathname.replace(/\/$/, "");
  } catch {
    return;
  }
}

export function protectedPage({ company, url, blocks }, text) {
  const norm = (s) =>
    s
      .normalize("NFKD")
      .replace(/[\p{M}\p{Cf}]/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  if (
    !Array.isArray(blocks) ||
    !norm(company) ||
    /^(confidential|unknown|undisclosed|private company|stealth)( |$)/.test(
      norm(company),
    )
  )
    return true;
  try {
    url = decodeURIComponent(url);
    if (/%[a-f0-9]{2}/i.test(url)) url = decodeURIComponent(url);
  } catch {
    return true;
  }
  const identity = norm(company + " " + url).replaceAll(" ", "");
  const words = " " + norm(company + " " + url + " " + text) + " ";
  const flat = words.replaceAll(" ", "");
  return blocks.some((item) => {
    const key = norm(item),
      compact = key.replaceAll(" ", "");
    return (
      key &&
      (words.includes(" " + key + " ") ||
        (compact.length >= 5 && identity.includes(compact)) ||
        (compact.length >= 8 && flat.includes(compact)) ||
        (compact.length >= 3 &&
          compact.length < 5 &&
          words.includes(" " + compact.split("").join(" ") + " ")))
    );
  });
}

// Preserve all employer text, including questions and other select options.
// Lever includes thousands of unrelated campus names in its school menu.
export function inspectForm() {
  const formText = [];
  const schools = new Set();
  if (location.hostname === "jobs.lever.co") {
    for (const select of document.querySelectorAll(
      ".application-question select",
    )) {
      const label =
        select
          .closest(".application-question")
          .querySelector(".application-label")?.textContent || "";
      if (
        /^please select your college or university[:\s✱*]*$/i.test(label.trim())
      )
        schools.add(select);
    }
  }
  if (!schools.size) formText.push(document.body.innerText);
  else {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (
        !parent ||
        parent.closest("script,style,noscript") ||
        schools.has(parent.closest("select"))
      )
        continue;
      formText.push(walker.currentNode.textContent);
    }
  }
  return {
    transcriptLabels: [...document.querySelectorAll("input[type=file]")]
      .filter(
        (el) =>
          el.type === "file" &&
          !el.disabled &&
          !el.files.length &&
          !el.matches("[name=resume],#resume,#resume-upload-input"),
      )
      .map((el) =>
        [
          el.labels?.[0]?.innerText,
          el.getAttribute("aria-label"),
          el
            .closest(".application-question,.field,.question,fieldset")
            ?.querySelector(".application-label,legend,label")?.innerText,
          el.name,
          el.id,
        ]
          .filter(Boolean)
          .join(" "),
      ),
    url: location.href,
    ready: !!document.querySelector(
      "input[type=file][name=resume],input[type=file]#resume,input#resume-upload-input",
    ),
    text: document.title + " " + formText.join(" "),
  };
}

// Helper to recognize transcript file inputs without touching resume/cover letter fields.
export function isTranscriptField(label) {
  const clean = (label || "").toLowerCase().trim();
  if (
    !clean ||
    /do not|not required to upload|official (?:academic )?transcript.*only/i.test(
      clean,
    )
  )
    return false;
  if (/cover\s*letter|r[eé]sum[eé]|cv\b|portfolio/.test(clean)) return false;
  return /\b(academic\s+|unofficial\s+|official\s+)?transcripts?\b/.test(clean);
}

// Injected in the isolated world of the verified top-level document only.
export async function fill(url, fields, pdf, name, transcript = null) {
  if (location.href !== url) throw Error();
  const resume = document.querySelector(
    "input[type=file][name=resume],input[type=file]#resume,input#resume-upload-input",
  );
  if (!resume || resume.files.length || resume.disabled) throw Error();
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const norm = (s) =>
    (s || "")
      .toLowerCase()
      .replace(/[✱*?:.]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const answers = new Map(fields.map(([q, a]) => [norm(q), a]));
  const visible = (el) =>
    el.getClientRects().length && !el.disabled && !el.readOnly;
  const write = (el, value) => {
    const proto =
      el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    for (const type of ["input", "change"])
      el.dispatchEvent(new Event(type, { bubbles: true }));
  };
  const file = new File(
    [Uint8Array.from(atob(pdf), (v) => v.charCodeAt(0))],
    name,
    { type: "application/pdf" },
  );
  const transfer = new DataTransfer();
  transfer.items.add(file);
  // Wait for the employer's controls to finish initializing before changing files.
  await wait(850);
  if (location.href !== url || !resume.isConnected || resume.files.length)
    throw Error();
  resume.files = transfer.files;
  resume.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  resume.dispatchEvent(new Event("change", { bubbles: true }));
  // Lever parses the attachment asynchronously and can overwrite contact fields.
  await wait(700);
  for (
    let i = 0;
    i < 60 && /analyzing resume|uploading/i.test(document.body.innerText);
    i++
  )
    await wait(250);
  const aliases = {
    name: "full name",
    first_name: "first name",
    last_name: "last name",
    email: "email",
    phone: "phone",
    "urls[LinkedIn]": "linkedin url",
    "urls[GitHub]": "github url",
    "urls[Portfolio]": "portfolio url",
    location: "current location",
    "location-input": "current location",
    candidateLocation: "current location",
    "eeo[gender]": "gender",
    "eeo[race]": "race",
    "eeo[veteran]": "veteran status",
  };
  const match = (key, label, value) => {
    const option = norm(label),
      wanted = norm(value);
    if (!option || !wanted) return false;
    if (option === wanted) return true;
    if (key === "country" && wanted === "united states")
      return option === "united states +1";
    if (key === "school") {
      const campus = (s) => s.replace(/ (?:at|-) /g, " ").replace(/\s+/g, " ");
      return campus(option) === campus(wanted);
    }
    if (key === "veteran status" && wanted === "i am not a veteran")
      return /^(i am not a protected veteran|no|i am not a veteran)$/.test(
        option,
      );
    if (key === "race" && wanted === "white")
      return ["white / caucasian", "white (not hispanic or latino)"].includes(
        option,
      );
    if (key === "disability status" && wanted === "no disability")
      return (
        option === "no" || option.startsWith("no, i do not have a disability")
      );
    if (key === "current location")
      return (
        option
          .replace(/, (usa|united states)$/, "")
          .replace("north carolina", "nc") ===
        wanted
          .replace(/, (usa|united states)$/, "")
          .replace("north carolina", "nc")
      );
    return false;
  };
  const missed = [];
  // React Select opens on mouseDown. A text value alone is only its search query.
  async function pick(el, key, value) {
    const root = el.closest(".select");
    const selected = () =>
      root.querySelector(".select__single-value")?.innerText.trim();
    const accepted = () =>
      match(key, selected(), value) ||
      (key === "country" &&
        norm(value) === "united states" &&
        selected() === "+1");
    if (selected()) return accepted();
    // Allow the focus update to commit before React handles the mouse event.
    el.focus();
    await wait(80);
    const open = () => {
      if (el.getAttribute("aria-expanded") !== "true") {
        for (const type of ["mousedown", "mouseup", "click"])
          el.dispatchEvent(
            new MouseEvent(type, {
              bubbles: true,
              cancelable: true,
              button: 0,
              view: window,
            }),
          );
      }
    };
    open();
    await wait(100);
    if (["current location", "school", "discipline"].includes(key)) {
      const search =
        key === "current location"
          ? value.split(",")[0]
          : key === "school"
            ? value.split(/ at | - /).pop()
            : value;
      write(el, search);
      await wait(120);
      open();
    }
    for (let i = 0; i < 30; i++) {
      await wait(100);
      if (location.href !== url || !el.isConnected) throw Error();
      const list =
        document.getElementById(el.getAttribute("aria-controls")) || root;
      const options = [...list.querySelectorAll("[role=option]")].filter(
        (o) =>
          visible(o) &&
          o.getAttribute("aria-disabled") !== "true" &&
          !o.closest("button,a,input") &&
          match(key, o.innerText, value),
      );
      if (options.length === 1) {
        options[0].click();
        await wait(100);
        if (accepted()) break;
      }
    }
    el.blur();
    await wait(50);
    return accepted();
  }
  let count = 0;
  for (const el of document.querySelectorAll("input,textarea,select")) {
    if (location.href !== url) throw Error();
    if (!["checkbox", "radio"].includes(el.type) && !visible(el)) continue;
    if (
      ![
        "text",
        "email",
        "tel",
        "url",
        "number",
        "date",
        "textarea",
        "select-one",
        "checkbox",
        "radio",
        "search",
      ].includes(el.type)
    )
      continue;
    const choice = ["checkbox", "radio"].includes(el.type);
    const labelEl = choice ? el.closest("label") : null;
    if (
      !visible(el) &&
      !(choice && labelEl && visible(labelEl) && !el.disabled)
    )
      continue;
    const label = choice
      ? labelEl?.querySelector(".application-answer-alternative")?.innerText ||
        el.labels?.[0]?.innerText ||
        labelEl?.innerText ||
        el.getAttribute("aria-label")
      : el.labels?.[0]?.innerText ||
        el.getAttribute("aria-label") ||
        el.closest(".application-question")?.querySelector(".application-label")
          ?.innerText;
    const group = el
      .closest(".application-question,.question,fieldset,.select")
      ?.querySelector(".application-label,.text,legend,label")?.innerText;
    let key =
      aliases[el.id] ||
      aliases[el.name] ||
      norm(choice ? group : label || group);
    if (
      typeof key !== "string" ||
      /consent|signature|certify|agree|acknowledge|authorize us|privacy/.test(
        key,
      )
    )
      continue;
    if (/^location \(city\)|^city of residence$/.test(key))
      key = "current location";
    if (
      /^(please select your gender|gender identity|i identify my gender as)/.test(
        key,
      )
    )
      key = "gender";
    if (
      /^(race\/ethnicity|please (?:identify|select) your race|i identify my ethnicity)/.test(
        key,
      )
    )
      key = "race";
    if (
      /^(please select your veteran|veteran status|if you believe you belong to any of the categories of protected veterans)/.test(
        key,
      )
    )
      key = "veteran status";
    if (/^(disability status|please select your disability)/.test(key))
      key = "disability status";
    if (
      choice &&
      /^i am (not a protected veteran|a protected veteran)/.test(norm(label))
    )
      key = "veteran status";
    if (choice && el.closest('[class*="pronoun" i],[id*="pronoun" i]'))
      key = "pronouns";
    if (key === "please select your college or university") key = "school";
    if (/^are you hispanic(?: or |\/)latino$/.test(key))
      key = "are you hispanic/latino";
    if (/^linkedin(?: profile)?(?: link| url)?$/.test(key))
      key = "linkedin url";
    if (key === "github profile") key = "github url";
    if (/^(?:portfolio|(?:personal )?website)(?: link| url)?$/.test(key))
      key = "portfolio url";
    let value = answers.get(key);
    if (!value && key.length >= 25) {
      for (const [k, v] of answers) {
        if (k.length >= 25 && (key.startsWith(k) || k.startsWith(key))) {
          value = v;
          break;
        }
      }
    }
    if (!value) continue;
    if (choice) {
      if (!el.checked && value.split("\n").some((v) => match(key, label, v))) {
        el.click();
        count++;
      }
    } else if (el.type === "select-one") {
      const opt = [...el.options].find(
        (o) => !o.disabled && match(key, o.text, value),
      );
      if (
        opt &&
        (!el.value || /select/i.test(el.selectedOptions[0]?.text || ""))
      ) {
        write(el, opt.value);
        count++;
      }
    } else if (
      el.getAttribute("role") === "combobox" ||
      el.id === "location-input"
    ) {
      if (el.closest(".select__control") && el.closest(".select")) {
        if (await pick(el, key, value)) count++;
        else missed.push(label || key);
        continue;
      }
      if (el.value) continue;
      el.focus();
      const search =
        key === "current location"
          ? value.split(",")[0]
          : key === "school"
            ? value.split(/ at | - /).pop()
            : value;
      if (
        ![
          "gender",
          "veteran status",
          "race",
          "disability status",
          "degree",
          "end date month",
        ].includes(key)
      )
        write(el, search);
      if (el.getAttribute("role") === "combobox")
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "ArrowDown",
            code: "ArrowDown",
            bubbles: true,
            cancelable: true,
          }),
        );
      for (let i = 0; i < 22; i++) {
        await wait(120);
        const list =
          document.getElementById(el.getAttribute("aria-controls")) ||
          el.parentElement.closest(
            ".select,.application-field,.application-question",
          ) ||
          el.parentElement;
        const option = [
          ...list.querySelectorAll(
            "[role=option],.dropdown-option,.dropdown-results > div,.location-option,.pac-item,li",
          ),
        ].find((o) => visible(o) && match(key, o.innerText, value));
        if (option && !option.closest("button,input,a")) {
          option.click();
          count++;
          break;
        }
      }
      if (el.id === "location-input" && !match(key, el.value, value)) {
        write(el, value);
        missed.push("Confirm current location");
      }
      el.blur();
    } else if (
      !el.value ||
      ["email", "phone", "first name", "last name", "full name"].includes(key)
    ) {
      write(el, value);
      count++;
    }
  }
  // Attach optional transcript only when explicitly authorized by the user and requested by the form.
  let transcriptAttached = null;
  if (
    transcript &&
    typeof transcript.pdf === "string" &&
    transcript.pdf.startsWith("JVBER") &&
    typeof transcript.name === "string" &&
    /\.pdf$/i.test(transcript.name)
  ) {
    const matchesTranscript = (label) => {
      const clean = (label || "").toLowerCase().trim();
      if (!clean) return false;
      if (/cover\s*letter|r[eé]sum[eé]|cv\b|portfolio/.test(clean))
        return false;
      return /\b(academic\s+|unofficial\s+|official\s+)?transcripts?\b/.test(
        clean,
      );
    };
    const fileLabel = (el) =>
      [
        el.labels?.[0]?.innerText,
        el.getAttribute("aria-label"),
        el
          .closest(".application-question,.field,.question,fieldset")
          ?.querySelector(".application-label,legend,label")?.innerText,
        el.name,
        el.id,
      ]
        .filter(Boolean)
        .join(" ");
    const transcriptInput = [
      ...document.querySelectorAll("input[type=file]"),
    ].find(
      (el) =>
        el !== resume &&
        !el.disabled &&
        !el.files.length &&
        matchesTranscript(fileLabel(el)),
    );
    if (transcriptInput) {
      const tFile = new File(
        [Uint8Array.from(atob(transcript.pdf), (v) => v.charCodeAt(0))],
        transcript.name,
        { type: "application/pdf" },
      );
      const tTransfer = new DataTransfer();
      tTransfer.items.add(tFile);
      if (location.href === url && transcriptInput.isConnected) {
        transcriptInput.files = tTransfer.files;
        transcriptInput.dispatchEvent(
          new Event("input", { bubbles: true, composed: true }),
        );
        transcriptInput.dispatchEvent(new Event("change", { bubbles: true }));
        await wait(700);
        for (
          let i = 0;
          i < 40 && /uploading/i.test(document.body.innerText);
          i++
        )
          await wait(250);
        transcriptAttached = document.body.innerText
          .toLowerCase()
          .includes(transcript.name.toLowerCase());
      }
    }
  }
  // A populated FileList alone does not mean that the employer accepted the PDF.
  const attached = document.body.innerText
    .toLowerCase()
    .includes(name.toLowerCase());
  const notice = document.createElement("div");
  notice.setAttribute("role", "status");
  notice.style.cssText =
    "position:sticky;top:0;z-index:9999;padding:12px;background:#172333;color:white;text-align:center;font:14px system-ui";
  notice.textContent = attached
    ? "Homebase · " +
      name +
      " is shown. Review all answers and remaining questions before submitting."
    : "Homebase · Résumé upload unconfirmed. Check the attachment and all required fields before submitting.";
  if (transcriptAttached === true) {
    notice.textContent += " Transcript " + transcript.name + " is shown.";
  } else if (transcriptAttached === false) {
    notice.textContent += " Transcript upload unconfirmed — check the field.";
  }
  const remaining = [
    ...document.querySelectorAll(
      "input:required,textarea:required,select:required,[aria-required=true]",
    ),
  ]
    .filter(
      (el) =>
        el.getClientRects().length && !el.disabled && el.validity?.valueMissing,
    )
    .map(
      (el) =>
        el.labels?.[0]?.innerText ||
        el.getAttribute("aria-label") ||
        el.name ||
        "Required field",
    );
  if (remaining.length)
    notice.textContent +=
      " Required: " + [...new Set(remaining)].join(", ") + ".";
  if (missed.length)
    notice.textContent += " Check dropdowns: " + missed.join(", ") + ".";
  document.body.prepend(notice);
  return { count, attached, transcriptAttached, missed, remaining };
}
