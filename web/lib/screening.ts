import type { QaItem } from "./career";

type Field = {
  id: string;
  question: string;
  kind?: "date" | "salary" | "percent";
  options?: string[];
};

export const screening: Field[] = [
  {
    id: "us-authorization",
    question: "Are you authorized to work in the United States?",
  },
  { id: "sponsorship-now", question: "Do you need employer sponsorship now?" },
  {
    id: "sponsorship-future",
    question: "Will you need employer sponsorship in the future?",
  },
  { id: "visa-dependent", question: "Do you rely on someone else for your visa?" },
  { id: "start-date", question: "Earliest available start date", kind: "date" },
  {
    id: "desired-salary",
    question: "Desired annual base salary (USD)",
    kind: "salary",
  },
  {
    id: "relocation",
    question: "Are you willing to relocate within the US?",
    options: ["Yes", "No", "Depends on location"],
  },
  { id: "remote", question: "Open to remote work?" },
  { id: "hybrid", question: "Open to hybrid work?" },
  { id: "onsite", question: "Open to on-site work?" },
  { id: "travel", question: "Maximum travel (%)", kind: "percent" },
  { id: "government", question: "Open to government positions?" },
  { id: "defense", question: "Open to defense contractors?" },
].map((field) => ({ ...field, id: "screening-" + field.id }) as Field);

export function isScreening(item: QaItem) {
  return screening.some((field) => field.id === item.id);
}

export function setAnswer(items: QaItem[], field: Field, answer: string) {
  const rest = items.filter((item) => item.id !== field.id);
  return answer
    ? [...rest, { id: field.id, question: field.question, answer }]
    : rest;
}

// Copy answers once. Never overwrite an application-specific edit when filling gaps.
export function fillAnswers(existing: QaItem[], defaults: QaItem[]) {
  const result = existing.map((item) => ({ ...item }));
  for (const field of [
    ...screening,
    ...defaults.filter((item) => !isScreening(item)),
  ]) {
    const item = defaults.find((d) => d.id === field.id);
    if (!item?.question.trim() || !item.answer.trim()) continue;
    const prior = result.find(
      (d) =>
        d.id === item.id ||
        d.question.trim().toLowerCase() === item.question.trim().toLowerCase(),
    );
    if (!prior) result.push({ ...item });
    else if (!prior.answer.trim()) prior.answer = item.answer;
  }
  return result;
}

export function invalidNumber(field: Field, value: string) {
  if (!value || (field.kind !== "salary" && field.kind !== "percent"))
    return false;
  return (
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(Number(value)) ||
    (field.kind === "percent" && Number(value) > 100)
  );
}

// This runs inside the signed-in page. Contact information never enters the form cache.
export function contactDraft(
  profile: { full_name: string; email: string; phone: string },
  url: string,
): QaItem[] {
  const greenhouse = new URL(url).hostname.endsWith(".greenhouse.io");
  const parts = profile.full_name.trim().split(/\s+/);
  const simple = parts.length === 2;
  const names = greenhouse
    ? [
        ["First name", simple ? parts[0] : ""],
        ["Last name", simple ? parts[1] : ""],
      ]
    : [["Full name", profile.full_name]];
  return [...names, ["Email", profile.email], ["Phone", profile.phone]].map(
    ([question, answer]) => ({
      id: "contact-" + question.toLowerCase().replace(" ", "-"),
      question,
      answer,
      required: question !== "Phone",
    }),
  );
}

export function progress(items: QaItem[]) {
  const fields = items.filter(
    (a) => a.id.startsWith("contact-") || a.id.startsWith("employer-"),
  );
  const missing = fields.filter((a) => !a.answer.trim());
  return {
    total: fields.length,
    filled: fields.length - missing.length,
    required: missing.filter((a) => a.required).length,
  };
}
