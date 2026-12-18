import type { QaItem } from "./career";

export function boardEndpoint(value: string) {
  try {
    const u = new URL(value);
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

export function mergeQuestions(
  answers: QaItem[],
  questions: QaItem[],
  links: { url: string }[] = [],
) {
  const result = answers.slice();
  for (const q of questions) {
    const index = result.findIndex(
      (a) => a.question.toLowerCase() === q.question.toLowerCase(),
    );
    if (index < 0) {
      const linkedin =
        /^linkedin (profile|url|profile url)$/i.test(q.question) && !q.choices
          ? links.find((l) =>
              /^https:\/\/(www\.)?linkedin\.com\/in\//i.test(l.url),
            )
          : undefined;
      result.push(linkedin ? { ...q, answer: linkedin.url } : q);
      continue;
    }
    const prior = result[index];
    if (prior.id.startsWith("screening-")) continue;
    if (q.choices && !q.choices.includes(prior.answer)) {
      result.push(q);
      continue;
    }
    result[index] = { ...q, answer: prior.answer };
  }
  return result;
}
