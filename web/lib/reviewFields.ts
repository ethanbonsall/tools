import type { CareerProfile, QaItem } from "./career";

// Greenhouse renders education and work eligibility outside the public questions array.
export function extraFields(profile: CareerProfile, answers: QaItem[]) {
  const [edu] = profile.education;
  const saved = (id: string) =>
    answers.find((a) => a.id === "screening-" + id)?.answer;
  const now = saved("sponsorship-now"),
    later = saved("sponsorship-future");
  const sponsor =
    now === "Yes" || later === "Yes"
      ? "Yes"
      : now === "No" && later === "No"
        ? "No"
        : "";
  const result = [
    [
      "Are you legally authorized to work in the United States?",
      saved("us-authorization") || "",
    ],
    [
      "Do you currently, or will you in the future, require sponsorship for employment authorization?",
      sponsor,
    ],
    ["Location (City)", profile.location],
  ];
  if (/(?:,\s*|^)(USA|US|United States)$/i.test(profile.location))
    result.push(["Country", "United States"]);
  if (edu) {
    const grad = edu.gradDate?.trim().match(/^([A-Za-z]+)\s+(?:\d{1,2},?\s+)?(\d{4})$/);
    result.push(
      ["School", edu.school],
      [
        "Degree",
        /^b\.?\s*(s|a|sc)\.?$/i.test(edu.degree)
          ? "Bachelor's Degree"
          : edu.degree,
      ],
      ["Discipline", edu.field?.split(/ and | & /i)[0]],
      ["End date month", grad?.[1] || ""],
      ["End date year", grad?.[2] || ""],
    );
  }
  return result
    .filter(([, value]) => value?.trim())
    .map(([question, answer]) => ({ question, answer }));
}
