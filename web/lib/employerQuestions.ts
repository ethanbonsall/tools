import type { QaItem } from "./career";

export function boardEndpoint(value: string) {
  try {
    const u = new URL(value);
    const lever = u.pathname.match(
      /^\/([\w-]{1,100})\/([a-f0-9-]{36})(?:\/apply)?\/?$/i,
    );
    if (u.origin === "https://jobs.lever.co" && lever)
      return u.origin + "/" + lever[1] + "/" + lever[2] + "/apply";
    const m = u.pathname.match(
      /^\/([a-zA-Z0-9_-]{1,100})\/jobs\/(\d{1,18})\/?$/,
    );
    if (
      !m ||
      ![
        "https://boards.greenhouse.io",
        "https://job-boards.greenhouse.io",
      ].includes(u.origin)
    )
      return null;
    return (
      "https://boards-api.greenhouse.io/v1/boards/" +
      m[1] +
      "/jobs/" +
      m[2] +
      "?questions=true"
    );
  } catch {
    return null;
  }
}

// Request only the public job form. Demographics, compliance and consent remain on the employer's site.
export function employerQuestions(data: unknown): QaItem[] {
  if (
    !data ||
    typeof data !== "object" ||
    !("questions" in data) ||
    !Array.isArray(data.questions)
  )
    throw Error("Missing form");
  return data.questions.slice(0, 50).flatMap((q) => {
    const field = q?.fields?.[0];
    if (
      !field ||
      typeof q.label !== "string" ||
      typeof field.name !== "string" ||
      !/^question_\d+(?:\[\])?$/.test(field.name) ||
      !q.label.trim() ||
      sensitive.test(q.label) ||
      q.label.length > 1500 ||
      ![
        "input_text",
        "textarea",
        "multi_value_single_select",
        "multi_value_multi_select",
      ].includes(field.type)
    )
      return [];
    const choices: string[] = Array.isArray(field.values)
      ? field.values.flatMap((v: { label?: string }) =>
          typeof v?.label === "string" && v.label.length <= 180
            ? [v.label]
            : [],
        )
      : [];
    return [
      {
        id: "employer-" + field.name,
        question: q.label.trim(),
        answer: "",
        required: q.required === true,
        ...(choices.length && choices.length <= 80
          ? { choices, multiple: field.type === "multi_value_multi_select" }
          : {}),
      },
    ];
  });
}

const sensitive =
  /\b(gender|pronouns?|race|racial|ethnic\w*|sexual|disabilit\w*|veteran\w*|demographic\w*|religion|orientation|attest|certify|consent|signature|privacy|agree|disclosure|date of birth|social security|criminal|national origin|accommodation|medical|protected status)\b/i;

function decode(text: string) {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function leverQuestions(html: string) {
  if (!/name="resume"/i.test(html) || !/name="email"/i.test(html))
    throw Error("No Lever form");
  const questions: QaItem[] = [];
  for (const [tag] of html.matchAll(/<input\b[^>]*>/gi)) {
    const card = tag.match(/name="cards\[([\w-]+)\]\[baseTemplate\]"/);
    if (!card) continue;
    const template = JSON.parse(
      decode(tag.match(/value="([^"]+)"/)?.[1] ?? ""),
    );
    if (sensitive.test(template.text ?? template.title ?? "")) continue;
    for (const field of template.fields ?? []) {
      const question = typeof field.text === "string" ? field.text.trim() : "";
      if (
        !question ||
        question.length > 1500 ||
        sensitive.test(question) ||
        !/^[\w-]{1,100}$/.test(field.id)
      )
        continue;
      if (
        ![
          "text",
          "textarea",
          "multiple-select",
          "multiple-choice",
          "dropdown",
          "input",
        ].includes(field.type)
      )
        continue;
      const choices: string[] = Array.isArray(field.options)
        ? field.options.flatMap((o: { text: string }) =>
            typeof o?.text === "string" && o.text.length <= 180 ? [o.text] : [],
          )
        : [];
      questions.push({
        id: "employer-" + card[1] + "-" + field.id,
        question,
        required: field.required === true,
        answer: "",
        ...(choices.length && choices.length <= 80
          ? { choices, multiple: field.type === "multiple-select" }
          : {}),
      });
    }
  }
  for (const key of ["LinkedIn", "GitHub", "Portfolio"]) {
    if (html.includes('name="urls[' + key + ']"'))
      questions.push({
        id: "employer-url-" + key,
        question: key + " URL",
        answer: "",
      });
  }
  return questions.slice(0, 50);
}

export async function readForm(url: string) {
  const endpoint = boardEndpoint(url);
  if (!endpoint) throw Error("Unsupported posting");
  const response = await fetch(endpoint, {
    redirect: "error",
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok || !response.body) throw Error("Posting unavailable");
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let raw = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
    if (raw.length > 2500000) {
      await reader.cancel();
      throw Error("Form too large");
    }
  }
  raw += decoder.decode();
  return endpoint.startsWith("https://jobs.lever.co/")
    ? leverQuestions(raw)
    : employerQuestions(JSON.parse(raw));
}

export type ProfileHints = {
  location?: string;
  gpa?: string;
  gradDate?: string;
};

function parseGradTerm(raw?: string): { year: number; month: number } | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  const months: Record<string, number> = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
    apr: 4, april: 4, may: 5, spring: 5,
    jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, summer: 7,
    sep: 9, sept: 9, september: 9, oct: 10, october: 10, fall: 10,
    nov: 11, november: 11, dec: 12, december: 12, winter: 12,
  };
  const m = s.match(/\b([a-z]+)\s+(?:\d{1,2},?\s+)?(\d{4})\b/);
  if (!m || !months[m[1]]) return null;
  return { month: months[m[1]], year: Number(m[2]) };
}

function matchGpaChoice(gpaRaw: string | undefined, choices: string[]): string {
  if (!gpaRaw) return "";
  const m = gpaRaw.match(/\d+(?:\.\d+)?/);
  if (!m) return "";
  const gpa = Number(m[0]);
  if (!Number.isFinite(gpa) || gpa <= 0 || gpa > 4.5) return "";
  for (const c of choices) {
    const clean = c.trim();
    const range = clean.match(/^(\d+(?:\.\d+)?)\s*[-–—to]+\s*(\d+(?:\.\d+)?)$/i);
    if (range) {
      const lo = Number(range[1]), hi = Number(range[2]);
      if (gpa >= lo && gpa <= hi) return c;
    }
    const lt = clean.match(/^<\s*(\d+(?:\.\d+)?)$/);
    if (lt && gpa < Number(lt[1])) return c;
    const gt = clean.match(/^(?:>|>=|above|over)?\s*(\d+(?:\.\d+)?)\+$/i);
    if (gt && gpa >= Number(gt[1])) return c;
  }
  return "";
}

function matchGradChoice(gradRaw: string | undefined, choices: string[]): string {
  const grad = parseGradTerm(gradRaw);
  if (!grad) return "";
  const score = grad.year * 12 + grad.month;
  const termRange = (c: string): [number, number] | null => {
    const s = c.trim().toLowerCase();
    const y = s.match(/\b(\d{4})\b/);
    if (!y) return null;
    const year = Number(y[1]);
    if (/\bspring\b|\bmay\b/.test(s)) return [year * 12 + 1, year * 12 + 5];
    if (/\bsummer\b|\bjune?\b|\bjuly?\b|\baug(?:ust)?\b/.test(s))
      return [year * 12 + 6, year * 12 + 8];
    if (/\bfall\b|\bdec(?:ember)?\b|\bnov(?:ember)?\b|\boct(?:ober)?\b|\bsep(?:t(?:ember)?)?\b/.test(s))
      return [year * 12 + 9, year * 12 + 12];
    const parsed = parseGradTerm(s);
    return parsed ? [parsed.year * 12 + parsed.month, parsed.year * 12 + parsed.month] : null;
  };
  for (const c of choices) {
    const range = termRange(c);
    if (!range) continue;
    const low = c.toLowerCase();
    if (/or later|\+$|after/.test(low) && score >= range[0]) return c;
    if (/or earlier|before/.test(low) && score <= range[1]) return c;
    if (!/or later|or earlier/.test(low) && score >= range[0] && score <= range[1])
      return c;
  }
  return "";
}

export function suggestedAnswer(
  q: QaItem,
  answers: QaItem[],
  links: { url: string }[],
  skills: string[] = [],
  hints: ProfileHints = {},
) {
  const label = q.question
    .toLowerCase()
    .replace(/[?:*.]+$/, "")
    .trim();
  const answer = (id: string) =>
    answers.find((a) => a.id === "screening-" + id)?.answer;
  const exact = answers.find(
    (a) => a.question.trim().toLowerCase() === q.question.toLowerCase(),
  );
  if (sensitive.test(label)) return "";
  // When availability has already begun, propose today rather than a past start.
  if (!q.choices && (!exact || exact.id === "screening-start-date" || /^\d{2}\/\d{4}$/.test(exact.answer))) {
    const start = answer("start-date");
    if (start && /^\d{4}-\d{2}-\d{2}$/.test(start)) {
      const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/New_York" });
      const date = start < today ? today : start;
      if (/^(earliest (available )?start date|when can you start)$/.test(label))
        return date;
      if (/available to start.*month\/year/.test(label) && exact?.answer === start.slice(5, 7) + "/" + start.slice(0, 4))
        return date.slice(5, 7) + "/" + date.slice(0, 4);
    }
  }
  if (exact && q.multiple && q.choices) {
    const selected = exact.answer
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (selected.length && selected.every((s) => q.choices?.includes(s)))
      return selected.join("\n");
  }
  if (exact && (!q.choices || q.choices.includes(exact.answer)))
    return exact.answer;
  const urls = links
    .map((l) => l.url)
    .filter((url) => /^https?:\/\/[^@\s]+$/i.test(url));
  const github = urls.find((u) =>
    /^https?:\/\/(www\.)?github\.com\/[\w-]+\/?$/i.test(u),
  );
  if (!q.choices) {
    if (/^linkedin(?: profile)?(?: link| url)?$/.test(label))
      return (
        urls.find((u) => /^https?:\/\/(www\.)?linkedin\.com\/in\//i.test(u)) ??
        ""
      );
    if (
      /^(github( profile| url| profile url)?|bonus points for linking your github or portfolio)$/.test(
        label,
      )
    )
      return github ?? "";
    if (/^(portfolio( url| website)?|(?:personal )?website(?: link| url)?)$/.test(label))
      return urls.find((u) => !/(linkedin\.com|github\.com)/i.test(u)) ?? "";
    if (/^(earliest (available )?start date|when can you start)$/.test(label))
      return answer("start-date") ?? "";
    if (/^desired annual (base )?salary \(usd\)$/.test(label))
      return answer("desired-salary") ?? "";
  }
  if (
    q.multiple &&
    q.choices &&
    /^which of the following (technologies|programming languages|tools)/.test(
      label,
    )
  ) {
    const known = new Set(skills.map((s) => s.trim().toLowerCase()));
    return q.choices
      .filter((c) => known.has(c.trim().toLowerCase()))
      .join("\n");
  }
  let candidate: string | undefined;
  const auth = answer("us-authorization"),
    now = answer("sponsorship-now"),
    future = answer("sponsorship-future");
  if (
    /^are you (legally )?authorized to work in (the )?(united states|us|u\.s\.a?)$/.test(
      label,
    )
  )
    candidate = auth;
  if (
    (label.includes("unrestricted right to work") ||
      /^are you (legally )?authorized to work in the united states without current or future sponsorship$/.test(
        label,
      )) &&
    auth
  ) {
    candidate =
      auth === "No"
        ? "No"
        : now && future
          ? auth === "Yes" && now === "No" && future === "No"
            ? "Yes"
            : "No"
          : "";
  }
  if (
    /^(will|do) you (now or in the future )?(require|need) (visa |employment )?sponsorship( for work authorization| now or in the future)?$/.test(
      label,
    ) &&
    label.includes("future") &&
    now &&
    future
  )
    candidate = now === "Yes" || future === "Yes" ? "Yes" : "No";
  if (
    /^are you (willing|open) to relocate( within the (us|united states))?$/.test(
      label,
    )
  )
    candidate = answer("relocation");
  const cityReloc = label.match(
    /(?:currently located in,\s*or\s+)?willing to relocate to\s+([a-z][a-z .'-]{1,40})$/,
  );
  if (cityReloc) {
    const city = cityReloc[1].trim().replace(/[?.!]+$/, "");
    const loc = (hints.location ?? "").toLowerCase();
    if (city && loc.includes(city)) candidate = "Yes";
    else candidate = answer("relocation");
  }
  if (q.choices && /\bgpa\b|overall average grade/.test(label)) {
    const gpaMatch = matchGpaChoice(hints.gpa, q.choices);
    if (gpaMatch) return gpaMatch;
  }
  if (q.choices && /expected graduation date/.test(label)) {
    const gradMatch = matchGradChoice(hints.gradDate, q.choices);
    if (gradMatch) return gradMatch;
  }
  if (
    q.choices &&
    /years of full-time,\s*post-graduate work experience/.test(label)
  ) {
    const grad = parseGradTerm(hints.gradDate);
    if (grad) {
      const today = new Date();
      const gradTime = new Date(grad.year, grad.month - 1, 28).getTime();
      if (gradTime > today.getTime()) {
        const zero = q.choices.find((c) => /^0\b|^none\b|^less than 1/i.test(c.trim()));
        if (zero) return zero;
      }
    }
  }
  if (!candidate || !["Yes", "No"].includes(candidate)) return "";
  return q.choices
    ? (q.choices.find((c) => c.toLowerCase() === candidate?.toLowerCase()) ??
        "")
    : candidate;
}

export function mergeQuestions(
  answers: QaItem[],
  questions: QaItem[],
  links: { url: string }[] = [],
  skills: string[] = [],
  hints: ProfileHints = {},
) {
  const result = answers.slice();
  for (const q of questions) {
    if (sensitive.test(q.question)) continue;
    const index = result.findIndex(
      (a) => a.question.toLowerCase() === q.question.toLowerCase(),
    );
    const next = {
      ...q,
      answer: suggestedAnswer(q, answers, links, skills, hints),
    };
    if (index < 0) result.push(next);
    else if (!result[index].id.startsWith("screening-")) result[index] = next;
  }
  return result;
}
