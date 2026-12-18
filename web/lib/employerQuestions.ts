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

export function suggestedAnswer(
  q: QaItem,
  answers: QaItem[],
  links: { url: string }[],
  skills: string[] = [],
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
    if (/^linkedin (profile|url|profile url)$/.test(label))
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
    if (/^(portfolio( url| website)?|website|personal website)$/.test(label))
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
    /^are you (legally )?authorized to work in the united states without current or future sponsorship$/.test(
      label,
    ) &&
    auth &&
    now &&
    future
  )
    candidate =
      auth === "Yes" && now === "No" && future === "No" ? "Yes" : "No";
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
) {
  const result = answers.slice();
  for (const q of questions) {
    if (sensitive.test(q.question)) continue;
    const index = result.findIndex(
      (a) => a.question.toLowerCase() === q.question.toLowerCase(),
    );
    const next = { ...q, answer: suggestedAnswer(q, answers, links, skills) };
    if (index < 0) result.push(next);
    else if (!result[index].id.startsWith("screening-")) result[index] = next;
  }
  return result;
}
